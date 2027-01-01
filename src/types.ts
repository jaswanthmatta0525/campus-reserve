export type UserRole = 'STUDENT' | 'STAFF' | 'COUNSELOR';

export type ModuleType = 'AUDITORIUM' | 'LIBRARY_SPORTS' | 'COUNSELING';

export type BookingStatus =
  | 'HELD'
  | 'PENDING_APPROVAL'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'REJECTED'
  | 'CHECKED_IN';

export type SlotLockStatus = 'HELD' | 'CONFIRMED';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  studentId: string | null;
}

export interface StudentRecord {
  studentId: string;
  name: string;
  department: string;
  isActive: boolean;
}

export interface FacilityRecord {
  id: string;
  name: string;
  moduleType: ModuleType;
  minStudentIds: number;
  requiresPayment: boolean;
  holdMinutes: number;
  feeAmount: number;
}

export interface FirestoreTimestampLike {
  toMillis: () => number;
  toDate?: () => Date;
}

export type TimestampValue = FirestoreTimestampLike | number | Date | string | null;

export interface BookingRecord {
  id: string;
  referenceCode: string | null;
  facilityId: string;
  facilityName: string;
  moduleType: ModuleType;
  requesterUid: string;
  assignedCounselorUid: string | null;
  date: string; // YYYY-MM-DD
  slotId: string; // e.g. "10:00-11:00"
  status: BookingStatus;
  holdExpiresAt: TimestampValue;
  participantIds: string[];
  checkedInAt: TimestampValue;
  checkedInBy: string | null;
  createdAt: TimestampValue;
}

export interface SlotLockRecord {
  id: string;
  bookingId: string;
  status: SlotLockStatus;
  holdExpiresAt: TimestampValue;
}

export type AppView =
  | 'auditorium'
  | 'library-sports'
  | 'counseling'
  | 'my-bookings'
  | 'check-in';

export type CodePrefix = 'AUD' | 'SPT' | 'LIB' | 'CNS';
