import {
  ALLOWED_STUDENT_ID_SET,
  MIN_STUDENT_IDS_BY_CATEGORY,
  STUDENT_ID_REGEX,
} from '../constants/campus';
import type { FacilityRecord, StudentRecord } from '../types';

export interface ParsedStudentIds {
  rawTokens: string[];
  uniqueIds: string[];
  duplicateIds: string[];
}

export interface StudentValidationError {
  code: 'EMPTY' | 'INVALID_FORMAT' | 'DUPLICATE' | 'BELOW_MINIMUM' | 'NOT_FOUND' | 'INACTIVE';
  message: string;
  ids?: string[];
}

export interface StudentValidationResult {
  valid: boolean;
  normalizedIds: string[];
  duplicateIds: string[];
  invalidFormatIds: string[];
  missingIds: string[];
  inactiveIds: string[];
  errors: StudentValidationError[];
}

/**
 * Splits raw comma/whitespace/newline-separated Student IDs, trims, uppercases,
 * deduplicates, and records any duplicates found.
 */
export function normalizeStudentIds(rawInput: string | string[]): ParsedStudentIds {
  const rawList = Array.isArray(rawInput)
    ? rawInput.flatMap((entry) => entry.split(/[\s,;]+/))
    : rawInput.split(/[\s,;]+/);

  const rawTokens = rawList.map((token) => token.trim().toUpperCase()).filter(Boolean);
  const seen = new Set<string>();
  const duplicatesSet = new Set<string>();
  const uniqueIds: string[] = [];

  for (const id of rawTokens) {
    if (seen.has(id)) {
      duplicatesSet.add(id);
    } else {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  return {
    rawTokens,
    uniqueIds,
    duplicateIds: Array.from(duplicatesSet),
  };
}

export function isAuthorizedRosterStudentId(studentId: string): boolean {
  const clean = studentId.trim().toUpperCase();
  return STUDENT_ID_REGEX.test(clean) && ALLOWED_STUDENT_ID_SET.has(clean);
}

export function resolveMinStudentIds(
  facility: Pick<FacilityRecord, 'id' | 'name' | 'minStudentIds'>
): number {
  if (facility.minStudentIds > 0) {
    return facility.minStudentIds;
  }
  const key = `${facility.id} ${facility.name}`.toLowerCase();
  for (const [match, count] of Object.entries(MIN_STUDENT_IDS_BY_CATEGORY)) {
    if (key.includes(match)) {
      return count;
    }
  }
  return 0;
}

/**
 * Validates normalized Student IDs against BOTH the 10-student authorized roster
 * AND fetched Firestore `students/{studentId}` documents.
 */
export function validateStudentIdsForFacility(
  parsed: ParsedStudentIds,
  minStudentIds: number,
  studentMap: Map<string, StudentRecord | null>
): StudentValidationResult {
  const errors: StudentValidationError[] = [];
  const invalidFormatIds: string[] = [];
  const missingIds: string[] = [];
  const inactiveIds: string[] = [];

  if (parsed.uniqueIds.length === 0) {
    errors.push({
      code: 'EMPTY',
      message: `Enter at least ${minStudentIds} valid 10-character Student IDs to reserve this facility.`,
    });
  }

  if (parsed.duplicateIds.length > 0) {
    errors.push({
      code: 'DUPLICATE',
      message: `Duplicate Student ID${parsed.duplicateIds.length > 1 ? 's' : ''} entered: ${parsed.duplicateIds.join(', ')}. Each participant must be unique.`,
      ids: parsed.duplicateIds,
    });
  }

  for (const id of parsed.uniqueIds) {
    if (!STUDENT_ID_REGEX.test(id)) {
      invalidFormatIds.push(id);
      continue;
    }
    if (!ALLOWED_STUDENT_ID_SET.has(id)) {
      missingIds.push(id);
      continue;
    }
    const record = studentMap.get(id);
    if (!record) {
      missingIds.push(id);
    } else if (!record.isActive) {
      inactiveIds.push(id);
    }
  }

  if (invalidFormatIds.length > 0) {
    errors.push({
      code: 'INVALID_FORMAT',
      message: `Student ID${invalidFormatIds.length > 1 ? 's' : ''} must be exactly 10 alphanumeric characters (e.g. 26CR010101): ${invalidFormatIds.join(', ')}.`,
      ids: invalidFormatIds,
    });
  }

  if (parsed.uniqueIds.length > 0 && parsed.uniqueIds.length < minStudentIds) {
    errors.push({
      code: 'BELOW_MINIMUM',
      message: `Requires at least ${minStudentIds} distinct Student IDs (${parsed.uniqueIds.length} provided).`,
    });
  }

  if (missingIds.length > 0) {
    errors.push({
      code: 'NOT_FOUND',
      message: `Unregistered Student ID${missingIds.length > 1 ? 's' : ''}: ${missingIds.join(', ')}. Only registered students (26CR010101–26CR010110) are allowed.`,
      ids: missingIds,
    });
  }

  if (inactiveIds.length > 0) {
    errors.push({
      code: 'INACTIVE',
      message: `Inactive student account${inactiveIds.length > 1 ? 's' : ''} cannot be booked: ${inactiveIds.join(', ')}.`,
      ids: inactiveIds,
    });
  }

  return {
    valid: errors.length === 0,
    normalizedIds: parsed.uniqueIds,
    duplicateIds: parsed.duplicateIds,
    invalidFormatIds,
    missingIds,
    inactiveIds,
    errors,
  };
}
