import {
  ALLOWED_STUDENT_ID_SET,
  STAFF_ACCOUNTS,
  STUDENT_ID_REGEX,
  type StaffAccountSpec,
} from '../constants/campus';
import { normalizeNameForComparison } from './bookingLogic';

export function normalizeRosterId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function assertValidStudentLoginShape(params: {
  name: string;
  studentId: string;
}): { cleanName: string; cleanId: string } {
  const cleanName = params.name.trim().replace(/\s+/g, ' ');
  const cleanId = normalizeRosterId(params.studentId);

  if (!cleanName) {
    throw new Error('Enter your registered full name.');
  }
  if (!STUDENT_ID_REGEX.test(cleanId)) {
    throw new Error('Student ID must be exactly 10 alphanumeric characters (e.g. 26CR010101).');
  }
  if (!ALLOWED_STUDENT_ID_SET.has(cleanId)) {
    throw new Error(
      `Student ID ${cleanId} is not registered. Only valid campus IDs (26CR010101–26CR010110) can sign in.`
    );
  }
  return { cleanName, cleanId };
}

export function verifyStudentNameMatches(enteredName: string, registeredName: string, studentId: string): void {
  if (normalizeNameForComparison(enteredName) !== normalizeNameForComparison(registeredName)) {
    throw new Error(
      `The name "${enteredName.trim()}" does not match the registered record for Student ID ${studentId}.`
    );
  }
}

export function verifyStaffCredentials(params: {
  staffId: string;
  password: string;
}): StaffAccountSpec {
  const cleanId = normalizeRosterId(params.staffId);
  const password = params.password;

  if (!cleanId) {
    throw new Error('Enter your 10-character Staff or Counselor ID.');
  }
  if (!STUDENT_ID_REGEX.test(cleanId)) {
    throw new Error('Staff / Counselor ID must be exactly 10 alphanumeric characters.');
  }
  if (!password) {
    throw new Error('Enter your account password.');
  }

  const account = STAFF_ACCOUNTS.find((entry) => entry.id === cleanId);
  if (!account) {
    throw new Error(
      `Unregistered Staff / Counselor ID: ${cleanId}. Use an authorized 10-character account ID.`
    );
  }
  if (password !== account.password) {
    throw new Error(`Incorrect password for account ${cleanId}.`);
  }
  return account;
}
