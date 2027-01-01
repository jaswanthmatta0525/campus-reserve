import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ALLOWED_STUDENT_ID_SET,
  AUDITORIUM_HOLD_MINUTES,
  SEED_FACILITIES,
  SEED_STUDENTS,
  STAFF_ACCOUNTS,
} from '../constants/campus';
import type {
  BookingRecord,
  FacilityRecord,
  SlotLockRecord,
  StudentRecord,
  UserProfile,
  UserRole,
} from '../types';
import {
  buildSlotRangeId,
  canRoleAccessCodeForCheckIn,
  canRoleCheckInBooking,
  expandSlotRangeToHourlyIds,
  isDateInPast,
  isLockActive,
  makeSlotLockId,
  timestampToMillis,
} from '../utils/bookingLogic';
import {
  generateReferenceCode,
  getPrefixForFacility,
  normalizeReferenceCode,
} from '../utils/codes';
import {
  assertValidStudentLoginShape,
  verifyStaffCredentials,
  verifyStudentNameMatches,
} from '../utils/rosterValidation';
import {
  normalizeStudentIds,
  resolveMinStudentIds,
  validateStudentIdsForFacility,
  type StudentValidationResult,
} from '../utils/studentIds';
import { auth, db, isFirebaseConfigured } from './config.js';

const STUDENT_AUTH_PASSWORD = import.meta.env.VITE_STUDENT_AUTH_PASSWORD || 'CampusStudent#2027';

export class FirebaseConfigError extends Error {
  constructor() {
    super(
      'Firebase is not configured yet. Replace the placeholder keys in src/firebase/config.js with your real Firebase project credentials.'
    );
    this.name = 'FirebaseConfigError';
  }
}

export function assertFirebaseConfigured(): void {
  if (!isFirebaseConfigured) {
    throw new FirebaseConfigError();
  }
}

function getAuthErrorMessage(error: unknown): string {
  if (error instanceof FirebaseConfigError) {
    return error.message;
  }
  const code = (error as { code?: string })?.code ?? '';
  if (code === 'auth/operation-not-allowed') {
    return 'Enable Email/Password (or Google) sign-in in Firebase Console → Authentication → Sign-in method.';
  }
  if (code === 'auth/api-key-not-valid' || code === 'auth/invalid-api-key') {
    return 'Your Firebase API key in src/firebase/config.js is invalid. Verify it matches your Firebase project settings.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
    return 'Invalid ID or password. Double-check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account already exists with this email. Switch to Sign in instead.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing authentication.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Authentication failed. Please try again.';
}

export function getFriendlyFirestoreError(error: unknown, fallback: string): string {
  if (error instanceof FirebaseConfigError) {
    return error.message;
  }
  const code = (error as { code?: string })?.code ?? '';
  if (code === 'permission-denied') {
    return 'Permission denied by Firestore rules. Ensure you are signed in with the right role and publish the latest firestore.rules in Firebase Console.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Network connection interrupted. Please check your connection and try again.';
  }
  if (code === 'not-found') {
    return 'The requested record could not be found. Refresh and try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export async function ensureUserProfile(
  uid: string,
  fallback: Omit<UserProfile, 'uid'>
): Promise<UserProfile> {
  assertFirebaseConfigured();
  const userRef = doc(db, 'users', uid);
  const snap = await getDoc(userRef);

  if (snap.exists()) {
    const data = snap.data();
    return {
      uid,
      name: String(data.name ?? fallback.name),
      email: String(data.email ?? fallback.email),
      role: (data.role as UserRole) ?? fallback.role,
      studentId: data.studentId ? String(data.studentId) : fallback.studentId,
    };
  }

  const profile: UserProfile = {
    uid,
    name: fallback.name,
    email: fallback.email,
    role: fallback.role,
    studentId: fallback.studentId,
  };
  await setDoc(userRef, {
    name: profile.name,
    email: profile.email,
    role: profile.role,
    studentId: profile.studentId,
  });
  return profile;
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  assertFirebaseConfigured();
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) {
    return null;
  }
  const data = snap.data();
  return {
    uid,
    name: String(data.name ?? 'Campus User'),
    email: String(data.email ?? ''),
    role: (data.role as UserRole) ?? 'STUDENT',
    studentId: data.studentId ? String(data.studentId) : null,
  };
}

/**
 * Student / Club Login: requires Name and 10-character Student ID verified
 * against the authorized roster AND the Firestore `students/{studentId}` collection.
 * Authenticates via Firebase Auth first because firestore.rules requires isSignedIn().
 */
export async function signInStudentByIdAndName(params: {
  name: string;
  studentId: string;
}): Promise<UserProfile> {
  assertFirebaseConfigured();
  const { cleanName, cleanId } = assertValidStudentLoginShape(params);
  const syntheticEmail = `${cleanId.toLowerCase()}@campusreserve.edu`;

  try {
    let credential;
    try {
      credential = await signInWithEmailAndPassword(auth, syntheticEmail, STUDENT_AUTH_PASSWORD);
    } catch (signInErr) {
      const code = (signInErr as { code?: string })?.code ?? '';
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        try {
          credential = await createUserWithEmailAndPassword(
            auth,
            syntheticEmail,
            STUDENT_AUTH_PASSWORD
          );
        } catch (createErr) {
          const createCode = (createErr as { code?: string })?.code ?? '';
          if (createCode === 'auth/email-already-in-use') {
            throw signInErr;
          }
          throw createErr;
        }
      } else {
        throw signInErr;
      }
    }

    const studentSnap = await getDoc(doc(db, 'students', cleanId));
    if (!studentSnap.exists()) {
      await signOut(auth);
      throw new Error(
        `Student ID ${cleanId} was not found in the campus directory. Ask staff to seed the database first.`
      );
    }

    const studentData = studentSnap.data();
    if (!studentData.isActive) {
      await signOut(auth);
      throw new Error(`Student ID ${cleanId} is currently inactive and cannot sign in.`);
    }

    const registeredName = String(studentData.name ?? '');
    try {
      verifyStudentNameMatches(cleanName, registeredName, cleanId);
    } catch (mismatchErr) {
      await signOut(auth);
      throw mismatchErr;
    }

    await updateProfile(credential.user, { displayName: registeredName });

    const profile: UserProfile = {
      uid: credential.user.uid,
      name: registeredName,
      email: syntheticEmail,
      role: 'STUDENT',
      studentId: cleanId,
    };

    await setDoc(doc(db, 'users', credential.user.uid), {
      name: profile.name,
      email: profile.email,
      role: profile.role,
      studentId: profile.studentId,
    });

    return profile;
  } catch (error) {
    throw new Error(getAuthErrorMessage(error));
  }
}

/**
 * Staff / Counselor Login: strictly validates the 10-character ID and password
 * against the 3 authorized Staff/Counselor records, provisions Firebase Auth
 * on first sign-in if needed, and writes the user's own `users/{uid}` document.
 */
export async function signInStaffOrCounselor(params: {
  staffId: string;
  password: string;
}): Promise<UserProfile> {
  assertFirebaseConfigured();
  const account = verifyStaffCredentials(params);

  try {
    let credential;
    try {
      credential = await signInWithEmailAndPassword(auth, account.email, account.password);
    } catch (signInErr) {
      const code = (signInErr as { code?: string })?.code ?? '';
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        try {
          credential = await createUserWithEmailAndPassword(auth, account.email, account.password);
          await updateProfile(credential.user, { displayName: account.name });
        } catch (createErr) {
          const createCode = (createErr as { code?: string })?.code ?? '';
          if (createCode === 'auth/email-already-in-use') {
            throw signInErr;
          }
          throw createErr;
        }
      } else {
        throw signInErr;
      }
    }

    const profile: UserProfile = {
      uid: credential.user.uid,
      name: account.name,
      email: account.email,
      role: account.role,
      studentId: account.id,
    };

    await setDoc(doc(db, 'users', credential.user.uid), {
      name: profile.name,
      email: profile.email,
      role: profile.role,
      studentId: profile.studentId,
    });

    return profile;
  } catch (error) {
    throw new Error(getAuthErrorMessage(error));
  }
}

export async function signOutAccount(): Promise<void> {
  if (!isFirebaseConfigured) {
    return;
  }
  await signOut(auth);
}

/**
 * Writes the 5 facilities and exact 10 authorized students (26CR010101–26CR010110)
 * atomically. Does not delete from `students` (blocked by firestore.rules), and
 * refreshes the signed-in Staff/Counselor's own `users/{uid}` document when applicable.
 */
export async function seedDemoData(): Promise<{
  facilitiesWritten: number;
  studentsWritten: number;
  staffRosterCount: number;
}> {
  assertFirebaseConfigured();
  const batch = writeBatch(db);

  for (const facility of SEED_FACILITIES) {
    batch.set(doc(db, 'facilities', facility.id), {
      name: facility.name,
      moduleType: facility.moduleType,
      minStudentIds: facility.minStudentIds,
      requiresPayment: facility.requiresPayment,
      holdMinutes: facility.holdMinutes,
      feeAmount: facility.feeAmount,
    });
  }

  for (const student of SEED_STUDENTS) {
    batch.set(doc(db, 'students', student.studentId), {
      name: student.name,
      department: student.department,
      isActive: student.isActive,
    });
  }

  const currentUser = auth.currentUser;
  if (currentUser?.email) {
    const matchedStaff = STAFF_ACCOUNTS.find(
      (entry) => entry.email.toLowerCase() === currentUser.email?.toLowerCase()
    );
    if (matchedStaff) {
      batch.set(doc(db, 'users', currentUser.uid), {
        name: matchedStaff.name,
        email: matchedStaff.email,
        role: matchedStaff.role,
        studentId: matchedStaff.id,
      });
    }
  }

  await batch.commit();
  return {
    facilitiesWritten: SEED_FACILITIES.length,
    studentsWritten: SEED_STUDENTS.length,
    staffRosterCount: STAFF_ACCOUNTS.length,
  };
}

function mapFacilityDoc(id: string, data: Record<string, unknown>): FacilityRecord {
  return {
    id,
    name: String(data.name ?? id),
    moduleType: (data.moduleType as FacilityRecord['moduleType']) ?? 'LIBRARY_SPORTS',
    minStudentIds: Number(data.minStudentIds ?? 0),
    requiresPayment: Boolean(data.requiresPayment ?? false),
    holdMinutes: Number(data.holdMinutes ?? 0),
    feeAmount: Number(data.feeAmount ?? 0),
  };
}

function mapBookingDoc(id: string, data: Record<string, unknown>): BookingRecord {
  return {
    id,
    referenceCode: data.referenceCode ? String(data.referenceCode) : null,
    facilityId: String(data.facilityId ?? ''),
    facilityName: String(data.facilityName ?? ''),
    moduleType: (data.moduleType as BookingRecord['moduleType']) ?? 'LIBRARY_SPORTS',
    requesterUid: String(data.requesterUid ?? ''),
    assignedCounselorUid: data.assignedCounselorUid ? String(data.assignedCounselorUid) : null,
    date: String(data.date ?? ''),
    slotId: String(data.slotId ?? ''),
    status: (data.status as BookingRecord['status']) ?? 'HELD',
    holdExpiresAt: (data.holdExpiresAt as BookingRecord['holdExpiresAt']) ?? null,
    participantIds: Array.isArray(data.participantIds)
      ? data.participantIds.map((entry) => String(entry))
      : [],
    checkedInAt: (data.checkedInAt as BookingRecord['checkedInAt']) ?? null,
    checkedInBy: data.checkedInBy ? String(data.checkedInBy) : null,
    createdAt: (data.createdAt as BookingRecord['createdAt']) ?? null,
  };
}

function mapSlotLockDoc(id: string, data: Record<string, unknown>): SlotLockRecord {
  return {
    id,
    bookingId: String(data.bookingId ?? ''),
    status: (data.status as SlotLockRecord['status']) ?? 'HELD',
    holdExpiresAt: (data.holdExpiresAt as SlotLockRecord['holdExpiresAt']) ?? null,
  };
}

export function subscribeFacilities(
  onData: (facilities: FacilityRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertFirebaseConfigured();
  const q = query(collection(db, 'facilities'), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) => mapFacilityDoc(docSnap.id, docSnap.data()));
      onData(items);
    },
    (error) => onError(error)
  );
}

/**
 * Live listener on slotLocks for a given facility and date using document ID prefix range.
 * Keeps the exact 3-field slotLocks schema: { bookingId, status, holdExpiresAt }.
 */
export function subscribeSlotLocksForDate(
  facilityId: string,
  date: string,
  onData: (locksById: Record<string, SlotLockRecord>) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertFirebaseConfigured();
  const prefix = `${facilityId}_${date}_`;
  const q = query(
    collection(db, 'slotLocks'),
    where(documentId(), '>=', prefix),
    where(documentId(), '<=', `${prefix}\uf8ff`),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, SlotLockRecord> = {};
      for (const docSnap of snapshot.docs) {
        map[docSnap.id] = mapSlotLockDoc(docSnap.id, docSnap.data());
      }
      onData(map);
    },
    (error) => onError(error)
  );
}

/**
 * Module A — Paid Auditorium multi-hour hold creation via Firestore runTransaction.
 * Atomically locks all contiguous hourly slotLocks (1 to 8 hours) and enforces
 * lazy expiry on every hour in the range (holdExpiresAt <= now => FREE & overwritable).
 */
export async function createAuditoriumHold(params: {
  facility: FacilityRecord;
  date: string;
  startSlotId: string;
  durationHours: number;
  requesterUid: string;
}): Promise<{ booking: BookingRecord; lockIds: string[]; durationHours: number }> {
  assertFirebaseConfigured();
  if (isDateInPast(params.date)) {
    throw new Error('Choose today or a future date for your auditorium reservation.');
  }
  const safeDuration = Math.max(1, Math.min(8, Math.floor(params.durationHours)));
  const slotRangeId = buildSlotRangeId(params.startSlotId, safeDuration);
  const hourlySlotIds = expandSlotRangeToHourlyIds(slotRangeId);
  const lockIds = hourlySlotIds.map((hourSlotId) =>
    makeSlotLockId(params.facility.id, params.date, hourSlotId)
  );
  const lockRefs = lockIds.map((lockId) => doc(db, 'slotLocks', lockId));
  const newBookingRef = doc(collection(db, 'bookings'));
  const holdMinutes =
    params.facility.holdMinutes > 0 ? params.facility.holdMinutes : AUDITORIUM_HOLD_MINUTES;

  const createdHoldMillis = await runTransaction(db, async (transaction) => {
    const lockSnaps = await Promise.all(lockRefs.map((ref) => transaction.get(ref)));
    const nowMs = Date.now();
    const expiredBookingIds = new Set<string>();

    for (let i = 0; i < lockSnaps.length; i++) {
      const snap = lockSnaps[i];
      if (!snap.exists()) continue;

      const existingLock = mapSlotLockDoc(snap.id, snap.data());
      if (isLockActive(existingLock, nowMs)) {
        if (existingLock.status === 'CONFIRMED') {
          throw new Error(`Hour ${hourlySlotIds[i]} is already confirmed by another booking.`);
        }
        throw new Error(
          `Hour ${hourlySlotIds[i]} is currently on a payment hold. Choose a shorter duration or another start time.`
        );
      }

      if (existingLock.status === 'HELD' && existingLock.bookingId) {
        expiredBookingIds.add(existingLock.bookingId);
      }
    }

    const expiredRefsToUpdate = [];
    for (const prevBookingId of expiredBookingIds) {
      const prevRef = doc(db, 'bookings', prevBookingId);
      const prevSnap = await transaction.get(prevRef);
      if (prevSnap.exists() && prevSnap.data().status === 'HELD') {
        expiredRefsToUpdate.push(prevRef);
      }
    }

    const expiresAtMs = nowMs + holdMinutes * 60_000;
    const holdExpiresAt = Timestamp.fromMillis(expiresAtMs);

    for (const prevRef of expiredRefsToUpdate) {
      transaction.update(prevRef, {
        status: 'EXPIRED',
        holdExpiresAt: null,
      });
    }

    transaction.set(newBookingRef, {
      referenceCode: null,
      facilityId: params.facility.id,
      facilityName: params.facility.name,
      moduleType: 'AUDITORIUM',
      requesterUid: params.requesterUid,
      assignedCounselorUid: null,
      date: params.date,
      slotId: slotRangeId,
      status: 'HELD',
      holdExpiresAt,
      participantIds: [],
      checkedInAt: null,
      checkedInBy: null,
      createdAt: serverTimestamp(),
    });

    for (const lockRef of lockRefs) {
      transaction.set(lockRef, {
        bookingId: newBookingRef.id,
        status: 'HELD',
        holdExpiresAt,
      });
    }

    return expiresAtMs;
  });

  return {
    lockIds,
    durationHours: safeDuration,
    booking: {
      id: newBookingRef.id,
      referenceCode: null,
      facilityId: params.facility.id,
      facilityName: params.facility.name,
      moduleType: 'AUDITORIUM',
      requesterUid: params.requesterUid,
      assignedCounselorUid: null,
      date: params.date,
      slotId: slotRangeId,
      status: 'HELD',
      holdExpiresAt: createdHoldMillis,
      participantIds: [],
      checkedInAt: null,
      checkedInBy: null,
      createdAt: Date.now(),
    },
  };
}

/**
 * Module A — Confirms payment atomically across the booking and ALL hourly slotLocks,
 * generating a Crockford Base32 AUD-XXXX reference code.
 */
export async function confirmAuditoriumPayment(params: {
  bookingId: string;
  facilityId: string;
  date: string;
  slotId: string;
}): Promise<string> {
  assertFirebaseConfigured();
  const bookingRef = doc(db, 'bookings', params.bookingId);
  const hourlySlotIds = expandSlotRangeToHourlyIds(params.slotId);
  const lockRefs = hourlySlotIds.map((hourSlotId) =>
    doc(db, 'slotLocks', makeSlotLockId(params.facilityId, params.date, hourSlotId))
  );
  const generatedCode = generateReferenceCode('AUD');

  await runTransaction(db, async (transaction) => {
    const [bookingSnap, ...lockSnaps] = await Promise.all([
      transaction.get(bookingRef),
      ...lockRefs.map((ref) => transaction.get(ref)),
    ]);

    if (!bookingSnap.exists()) {
      throw new Error('Booking record no longer exists.');
    }
    const bookingData = bookingSnap.data();
    const nowMs = Date.now();
    const expiresMs = timestampToMillis(bookingData.holdExpiresAt);

    if (bookingData.status !== 'HELD') {
      throw new Error(`This booking can no longer be paid (current status: ${bookingData.status}).`);
    }

    if (expiresMs === null || expiresMs <= nowMs) {
      transaction.update(bookingRef, { status: 'EXPIRED', holdExpiresAt: null });
      lockSnaps.forEach((snap, idx) => {
        if (snap.exists() && snap.data().bookingId === params.bookingId) {
          transaction.delete(lockRefs[idx]);
        }
      });
      throw new Error('Your 5-minute payment hold has expired. Please select a slot again.');
    }

    const ownsAllLocks = lockSnaps.every(
      (snap) => snap.exists() && snap.data().bookingId === params.bookingId
    );
    if (!ownsAllLocks) {
      transaction.update(bookingRef, { status: 'EXPIRED', holdExpiresAt: null });
      throw new Error('One or more held hours expired and were reassigned. Please select another slot.');
    }

    transaction.update(bookingRef, {
      status: 'CONFIRMED',
      referenceCode: generatedCode,
      holdExpiresAt: null,
    });

    for (const lockRef of lockRefs) {
      transaction.set(lockRef, {
        bookingId: params.bookingId,
        status: 'CONFIRMED',
        holdExpiresAt: null,
      });
    }
  });

  return generatedCode;
}

/**
 * Module A — Marks booking EXPIRED and frees ALL hourly slotLocks owned by the hold.
 */
export async function expireAuditoriumHold(params: {
  bookingId: string;
  facilityId: string;
  date: string;
  slotId: string;
}): Promise<void> {
  assertFirebaseConfigured();
  const bookingRef = doc(db, 'bookings', params.bookingId);
  const hourlySlotIds = expandSlotRangeToHourlyIds(params.slotId);
  const lockRefs = hourlySlotIds.map((hourSlotId) =>
    doc(db, 'slotLocks', makeSlotLockId(params.facilityId, params.date, hourSlotId))
  );

  await runTransaction(db, async (transaction) => {
    const [bookingSnap, ...lockSnaps] = await Promise.all([
      transaction.get(bookingRef),
      ...lockRefs.map((ref) => transaction.get(ref)),
    ]);

    if (bookingSnap.exists() && bookingSnap.data().status === 'HELD') {
      transaction.update(bookingRef, {
        status: 'EXPIRED',
        holdExpiresAt: null,
      });
    }

    lockSnaps.forEach((snap, idx) => {
      if (snap.exists() && snap.data().bookingId === params.bookingId) {
        transaction.delete(lockRefs[idx]);
      }
    });
  });
}

/**
 * Module B — Looks up Student IDs against students/{studentId} in Firestore.
 */
export async function verifyStudentIds(
  facility: FacilityRecord,
  rawInput: string | string[]
): Promise<{
  validation: StudentValidationResult;
  foundStudents: StudentRecord[];
}> {
  assertFirebaseConfigured();
  const parsed = normalizeStudentIds(rawInput);
  const studentMap = new Map<string, StudentRecord | null>();
  const foundStudents: StudentRecord[] = [];

  await Promise.all(
    parsed.uniqueIds.map(async (studentId) => {
      const snap = await getDoc(doc(db, 'students', studentId));
      if (snap.exists()) {
        const data = snap.data();
        const record: StudentRecord = {
          studentId: snap.id,
          name: String(data.name ?? snap.id),
          department: String(data.department ?? 'General'),
          isActive: Boolean(data.isActive),
        };
        studentMap.set(studentId, record);
        foundStudents.push(record);
      } else {
        studentMap.set(studentId, null);
      }
    })
  );

  const minIds = resolveMinStudentIds(facility);
  const validation = validateStudentIdsForFacility(parsed, minIds, studentMap);
  return { validation, foundStudents };
}

/**
 * Module B — Atomically verifies students, creates slotLock, and writes CONFIRMED booking.
 */
export async function createLibrarySportsBooking(params: {
  facility: FacilityRecord;
  date: string;
  slotId: string;
  requesterUid: string;
  rawStudentIdsInput: string | string[];
}): Promise<{ booking: BookingRecord; validation: StudentValidationResult }> {
  assertFirebaseConfigured();
  if (isDateInPast(params.date)) {
    throw new Error('Choose today or a future date for your booking.');
  }
  const { validation } = await verifyStudentIds(params.facility, params.rawStudentIdsInput);

  if (!validation.valid) {
    throw new Error(validation.errors.map((err) => err.message).join(' '));
  }

  const lockId = makeSlotLockId(params.facility.id, params.date, params.slotId);
  const lockRef = doc(db, 'slotLocks', lockId);
  const bookingRef = doc(collection(db, 'bookings'));
  const prefix = getPrefixForFacility(params.facility);
  const referenceCode = generateReferenceCode(prefix);

  await runTransaction(db, async (transaction) => {
    const lockSnap = await transaction.get(lockRef);
    const nowMs = Date.now();
    let expiredPreviousBookingRef = null;

    if (lockSnap.exists()) {
      const existingLock = mapSlotLockDoc(lockSnap.id, lockSnap.data());
      if (isLockActive(existingLock, nowMs)) {
        throw new Error(
          existingLock.status === 'CONFIRMED'
            ? 'This slot is already booked.'
            : 'This slot is temporarily held and unavailable right now.'
        );
      }
      if (existingLock.status === 'HELD' && existingLock.bookingId) {
        const prevRef = doc(db, 'bookings', existingLock.bookingId);
        const prevSnap = await transaction.get(prevRef);
        if (prevSnap.exists() && prevSnap.data().status === 'HELD') {
          expiredPreviousBookingRef = prevRef;
        }
      }
    }

    if (expiredPreviousBookingRef) {
      transaction.update(expiredPreviousBookingRef, { status: 'EXPIRED' });
    }

    transaction.set(bookingRef, {
      referenceCode,
      facilityId: params.facility.id,
      facilityName: params.facility.name,
      moduleType: 'LIBRARY_SPORTS',
      requesterUid: params.requesterUid,
      assignedCounselorUid: null,
      date: params.date,
      slotId: params.slotId,
      status: 'CONFIRMED',
      holdExpiresAt: null,
      participantIds: validation.normalizedIds,
      checkedInAt: null,
      checkedInBy: null,
      createdAt: serverTimestamp(),
    });

    transaction.set(lockRef, {
      bookingId: bookingRef.id,
      status: 'CONFIRMED',
      holdExpiresAt: null,
    });
  });

  return {
    validation,
    booking: {
      id: bookingRef.id,
      referenceCode,
      facilityId: params.facility.id,
      facilityName: params.facility.name,
      moduleType: 'LIBRARY_SPORTS',
      requesterUid: params.requesterUid,
      assignedCounselorUid: null,
      date: params.date,
      slotId: params.slotId,
      status: 'CONFIRMED',
      holdExpiresAt: null,
      participantIds: validation.normalizedIds,
      checkedInAt: null,
      checkedInBy: null,
      createdAt: Date.now(),
    },
  };
}

/**
 * Module C — Private Counseling request. Never touches slotLocks.
 */
export async function submitCounselingRequest(params: {
  facility: FacilityRecord;
  date: string;
  slotId: string;
  requesterUid: string;
}): Promise<BookingRecord> {
  assertFirebaseConfigured();
  if (isDateInPast(params.date)) {
    throw new Error('Choose today or a future date for your counseling request.');
  }
  const bookingRef = doc(collection(db, 'bookings'));

  await setDoc(bookingRef, {
    referenceCode: null,
    facilityId: params.facility.id,
    facilityName: params.facility.name,
    moduleType: 'COUNSELING',
    requesterUid: params.requesterUid,
    assignedCounselorUid: null,
    date: params.date,
    slotId: params.slotId,
    status: 'PENDING_APPROVAL',
    holdExpiresAt: null,
    participantIds: [],
    checkedInAt: null,
    checkedInBy: null,
    createdAt: serverTimestamp(),
  });

  return {
    id: bookingRef.id,
    referenceCode: null,
    facilityId: params.facility.id,
    facilityName: params.facility.name,
    moduleType: 'COUNSELING',
    requesterUid: params.requesterUid,
    assignedCounselorUid: null,
    date: params.date,
    slotId: params.slotId,
    status: 'PENDING_APPROVAL',
    holdExpiresAt: null,
    participantIds: [],
    checkedInAt: null,
    checkedInBy: null,
    createdAt: Date.now(),
  };
}

export function subscribeMyBookings(
  uid: string,
  onData: (bookings: BookingRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertFirebaseConfigured();
  const q = query(
    collection(db, 'bookings'),
    where('requesterUid', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapBookingDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
      onData(items);
    },
    (error) => onError(error)
  );
}

export function subscribeMyCounselingRequests(
  uid: string,
  onData: (bookings: BookingRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertFirebaseConfigured();
  const q = query(
    collection(db, 'bookings'),
    where('requesterUid', '==', uid),
    where('moduleType', '==', 'COUNSELING'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapBookingDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
      onData(items);
    },
    (error) => onError(error)
  );
}

export function subscribeCounselingQueue(
  onData: (bookings: BookingRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  assertFirebaseConfigured();
  const q = query(
    collection(db, 'bookings'),
    where('moduleType', '==', 'COUNSELING'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((docSnap) => mapBookingDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => (timestampToMillis(b.createdAt) ?? 0) - (timestampToMillis(a.createdAt) ?? 0));
      onData(items);
    },
    (error) => onError(error)
  );
}

export async function decideCounselingRequest(params: {
  bookingId: string;
  counselorUid: string;
  decision: 'APPROVE' | 'REJECT';
}): Promise<string | null> {
  assertFirebaseConfigured();
  const bookingRef = doc(db, 'bookings', params.bookingId);
  const code = params.decision === 'APPROVE' ? generateReferenceCode('CNS') : null;

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(bookingRef);
    if (!snap.exists()) {
      throw new Error('Counseling request not found.');
    }
    const data = snap.data();
    if (data.moduleType !== 'COUNSELING') {
      throw new Error('Invalid booking module for counselor approval.');
    }
    if (data.status !== 'PENDING_APPROVAL') {
      throw new Error(`Request was already processed (${data.status}).`);
    }

    if (params.decision === 'APPROVE') {
      transaction.update(bookingRef, {
        status: 'CONFIRMED',
        referenceCode: code,
        assignedCounselorUid: params.counselorUid,
      });
    } else {
      transaction.update(bookingRef, {
        status: 'REJECTED',
        assignedCounselorUid: params.counselorUid,
      });
    }
  });

  return code;
}

/**
 * Role-isolated check-in lookup.
 * STAFF entering a CNS-* code MUST receive null ("Booking Not Found").
 * COUNSELOR may ONLY look up CNS-* codes.
 */
export async function lookupBookingForCheckIn(params: {
  rawCode: string;
  role: UserRole;
}): Promise<BookingRecord | null> {
  assertFirebaseConfigured();
  const normalizedCode = normalizeReferenceCode(params.rawCode);
  if (!canRoleAccessCodeForCheckIn(params.role, normalizedCode)) {
    return null;
  }

  if (params.role === 'COUNSELOR') {
    const q = query(
      collection(db, 'bookings'),
      where('moduleType', '==', 'COUNSELING'),
      where('referenceCode', '==', normalizedCode),
      limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return null;
    }
    const booking = mapBookingDoc(snapshot.docs[0].id, snapshot.docs[0].data());
    return canRoleCheckInBooking(params.role, booking) ? booking : null;
  }

  if (params.role === 'STAFF') {
    const [audSnap, libSportsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'bookings'),
          where('moduleType', '==', 'AUDITORIUM'),
          where('referenceCode', '==', normalizedCode),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'bookings'),
          where('moduleType', '==', 'LIBRARY_SPORTS'),
          where('referenceCode', '==', normalizedCode),
          limit(1)
        )
      ),
    ]);

    const matchedDoc = audSnap.docs[0] ?? libSportsSnap.docs[0];
    if (!matchedDoc) {
      return null;
    }
    const booking = mapBookingDoc(matchedDoc.id, matchedDoc.data());
    return canRoleCheckInBooking(params.role, booking) ? booking : null;
  }

  return null;
}

export async function performCheckIn(params: {
  bookingId: string;
  checkedInBy: string;
  role: UserRole;
}): Promise<void> {
  assertFirebaseConfigured();
  const bookingRef = doc(db, 'bookings', params.bookingId);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(bookingRef);
    if (!snap.exists()) {
      throw new Error('Booking Not Found');
    }
    const booking = mapBookingDoc(snap.id, snap.data());
    if (!canRoleCheckInBooking(params.role, booking)) {
      throw new Error('Booking Not Found');
    }
    if (booking.status === 'CHECKED_IN') {
      throw new Error('This booking has already been checked in.');
    }
    if (booking.status !== 'CONFIRMED') {
      throw new Error(`Only confirmed bookings can be checked in (current status: ${booking.status}).`);
    }

    transaction.update(bookingRef, {
      status: 'CHECKED_IN',
      checkedInAt: serverTimestamp(),
      checkedInBy: params.checkedInBy,
    });
  });
}

export async function fetchStudentsDirectory(): Promise<StudentRecord[]> {
  assertFirebaseConfigured();
  const snapshot = await getDocs(query(collection(db, 'students'), limit(50)));
  return snapshot.docs
    .filter((docSnap) => ALLOWED_STUDENT_ID_SET.has(docSnap.id))
    .map((docSnap) => ({
      studentId: docSnap.id,
      name: String(docSnap.data().name ?? docSnap.id),
      department: String(docSnap.data().department ?? ''),
      isActive: Boolean(docSnap.data().isActive),
    }))
    .sort((a, b) => a.studentId.localeCompare(b.studentId));
}

/**
 * Student / Owner cancellation: atomically removes an active booking document
 * and frees all associated slotLocks (single or multi-hour) so the slot returns
 * immediately to Available.
 */
export async function cancelBooking(params: {
  bookingId: string;
  requesterUid: string;
}): Promise<{ facilityName: string; date: string; slotId: string; releasedLocks: number }> {
  assertFirebaseConfigured();
  const bookingRef = doc(db, 'bookings', params.bookingId);

  try {
    return await runTransaction(db, async (transaction) => {
      const bookingSnap = await transaction.get(bookingRef);
      if (!bookingSnap.exists()) {
        throw new Error('Booking not found or already canceled.');
      }

      const booking = mapBookingDoc(bookingSnap.id, bookingSnap.data());
      if (booking.requesterUid !== params.requesterUid) {
        throw new Error('You can only cancel your own bookings.');
      }
      if (booking.status === 'CHECKED_IN') {
        throw new Error('Checked-in bookings cannot be canceled.');
      }
      if (booking.status === 'EXPIRED' || booking.status === 'REJECTED') {
        throw new Error(`This booking is already ${booking.status.toLowerCase()}.`);
      }

      let releasedLocks = 0;
      if (booking.moduleType === 'AUDITORIUM' || booking.moduleType === 'LIBRARY_SPORTS') {
        const hourlySlotIds = expandSlotRangeToHourlyIds(booking.slotId);
        const lockRefs = hourlySlotIds.map((hourSlotId) =>
          doc(db, 'slotLocks', makeSlotLockId(booking.facilityId, booking.date, hourSlotId))
        );
        const lockSnaps = await Promise.all(lockRefs.map((ref) => transaction.get(ref)));

        lockSnaps.forEach((snap, idx) => {
          if (snap.exists() && snap.data().bookingId === booking.id) {
            transaction.delete(lockRefs[idx]);
            releasedLocks += 1;
          }
        });
      }

      transaction.delete(bookingRef);
      return {
        facilityName: booking.facilityName,
        date: booking.date,
        slotId: booking.slotId,
        releasedLocks,
      };
    });
  } catch (error) {
    throw new Error(getFriendlyFirestoreError(error, 'Could not cancel booking. Please try again.'));
  }
}

/**
 * Staff-only one-click demo reset: deletes all accessible non-counseling bookings
 * and all slotLocks in chunked batches while leaving students, users, and facilities
 * completely untouched. Staff never reads or accesses COUNSELING records.
 */
export async function resetAllBookings(params: {
  requesterRole: UserRole;
}): Promise<{ bookingsDeleted: number; slotLocksDeleted: number }> {
  assertFirebaseConfigured();
  if (params.requesterRole !== 'STAFF') {
    throw new Error('Only authorized Staff accounts can reset bookings.');
  }

  try {
    const [bookingsSnap, locksSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'bookings'),
          where('moduleType', 'in', ['AUDITORIUM', 'LIBRARY_SPORTS'])
        )
      ),
      getDocs(collection(db, 'slotLocks')),
    ]);

    const deleteRefs = [
      ...locksSnap.docs.map((docSnap) => docSnap.ref),
      ...bookingsSnap.docs.map((docSnap) => docSnap.ref),
    ];

    const BATCH_LIMIT = 450;
    for (let i = 0; i < deleteRefs.length; i += BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const ref of deleteRefs.slice(i, i + BATCH_LIMIT)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    return {
      bookingsDeleted: bookingsSnap.size,
      slotLocksDeleted: locksSnap.size,
    };
  } catch (error) {
    throw new Error(
      getFriendlyFirestoreError(
        error,
        'Could not reset bookings. Verify Firestore permissions and try again.'
      )
    );
  }
}
