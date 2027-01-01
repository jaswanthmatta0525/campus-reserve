import type { FacilityRecord, StudentRecord, UserRole } from '../types';

export interface TimeSlot {
  id: string;
  label: string;
}

export const DAILY_TIME_SLOTS: readonly TimeSlot[] = [
  { id: '09:00-10:00', label: '09:00 – 10:00' },
  { id: '10:00-11:00', label: '10:00 – 11:00' },
  { id: '11:00-12:00', label: '11:00 – 12:00' },
  { id: '12:00-13:00', label: '12:00 – 13:00' },
  { id: '14:00-15:00', label: '14:00 – 15:00' },
  { id: '15:00-16:00', label: '15:00 – 16:00' },
  { id: '16:00-17:00', label: '16:00 – 17:00' },
  { id: '17:00-18:00', label: '17:00 – 18:00' },
] as const;

/**
 * 8 consecutive 1-hour blocks for Main Auditorium so custom 1–8 hour bookings
 * always span a single contiguous window.
 */
export const AUDITORIUM_TIME_SLOTS: readonly TimeSlot[] = [
  { id: '09:00-10:00', label: '09:00 – 10:00' },
  { id: '10:00-11:00', label: '10:00 – 11:00' },
  { id: '11:00-12:00', label: '11:00 – 12:00' },
  { id: '12:00-13:00', label: '12:00 – 13:00' },
  { id: '13:00-14:00', label: '13:00 – 14:00' },
  { id: '14:00-15:00', label: '14:00 – 15:00' },
  { id: '15:00-16:00', label: '15:00 – 16:00' },
  { id: '16:00-17:00', label: '16:00 – 17:00' },
] as const;

export const MIN_STUDENT_IDS_BY_CATEGORY: Record<string, number> = {
  badminton: 2,
  cricket: 5,
  volleyball: 6,
  study: 3,
  library: 3,
};

export const AUDITORIUM_HOLD_MINUTES = 5;

export const SEED_FACILITIES: readonly FacilityRecord[] = [
  {
    id: 'main-auditorium',
    name: 'Main Auditorium',
    moduleType: 'AUDITORIUM',
    minStudentIds: 0,
    requiresPayment: true,
    holdMinutes: 5,
    feeAmount: 1500,
  },
  {
    id: 'badminton-court-1',
    name: 'Badminton Court 1',
    moduleType: 'LIBRARY_SPORTS',
    minStudentIds: 2,
    requiresPayment: false,
    holdMinutes: 0,
    feeAmount: 0,
  },
  {
    id: 'cricket-ground',
    name: 'Cricket Ground',
    moduleType: 'LIBRARY_SPORTS',
    minStudentIds: 5,
    requiresPayment: false,
    holdMinutes: 0,
    feeAmount: 0,
  },
  {
    id: 'study-room-a',
    name: 'Study Room A',
    moduleType: 'LIBRARY_SPORTS',
    minStudentIds: 3,
    requiresPayment: false,
    holdMinutes: 0,
    feeAmount: 0,
  },
  {
    id: 'counseling-room',
    name: 'Counseling Room',
    moduleType: 'COUNSELING',
    minStudentIds: 0,
    requiresPayment: false,
    holdMinutes: 0,
    feeAmount: 0,
  },
] as const;

/**
 * Exact authorized 10-character student roster (doc ID = Student ID).
 */
export const SEED_STUDENTS: readonly StudentRecord[] = [
  { studentId: '26CR010101', name: 'Aarav Sharma', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010102', name: 'Diya Reddy', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010103', name: 'Rohan Verma', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010104', name: 'Ananya Nair', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010105', name: 'Karthik Rao', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010106', name: 'Meera Patel', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010107', name: 'Vikram Singh', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010108', name: 'Sneha Iyer', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010109', name: 'Arjun Mehta', department: 'Campus Roster', isActive: true },
  { studentId: '26CR010110', name: 'Kavya Joshi', department: 'Campus Roster', isActive: true },
] as const;

export const ALLOWED_STUDENT_ID_SET: ReadonlySet<string> = new Set(
  SEED_STUDENTS.map((student) => student.studentId)
);

export const STUDENT_ID_REGEX = /^[A-Z0-9]{10}$/;

export interface StaffAccountSpec {
  id: string;
  password: string;
  name: string;
  email: string;
  role: Extract<UserRole, 'STAFF' | 'COUNSELOR'>;
  summary: string;
}

/**
 * Exact authorized 10-character Staff / Counselor accounts.
 */
export const STAFF_ACCOUNTS: readonly StaffAccountSpec[] = [
  {
    id: 'STF2601001',
    password: 'staff@2601',
    name: 'Rajesh Kumar',
    email: 'stf2601001@campusreserve.edu',
    role: 'STAFF',
    summary: 'Verify and check in auditorium, library, and sports passes.',
  },
  {
    id: 'STF2601002',
    password: 'staff@2602',
    name: 'Priya Menon',
    email: 'stf2601002@campusreserve.edu',
    role: 'STAFF',
    summary: 'Verify and check in auditorium, library, and sports passes.',
  },
  {
    id: 'CNS2601001',
    password: 'counsel@2601',
    name: 'Dr. Sunita Desai',
    email: 'cns2601001@campusreserve.edu',
    role: 'COUNSELOR',
    summary: 'Review private counseling requests and check in CNS passes.',
  },
] as const;
