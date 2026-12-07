import type { Request } from 'express';
import { z } from 'zod';
import { COMMEMORATIVE_AWARD_LABELS } from '../domain/award-nomination';
import { memberNameSchema } from '../domain/member-profile';
import { ApiError } from '../utils/ApiError';
import { readFirstSheet, toExcelSheet, WorkbookReadError, type SheetRow } from '../utils/excel-sheet';
import { logger } from '../utils/logger';
import { registerApplicant } from './auth.service';
import { currentMembershipPolicy } from './membership-policy.service';
import { normalizeEmail } from './otp.service';

export const STUDENT_IMPORT_HEADERS = [
  'first_name',
  'last_name',
  'email',
  'phone',
  'professional_type',
  'organization',
  'photo_path',
  'address',
  'credentials',
  'research_interests',
  'award_1',
  'award_2',
  'document_path',
  'terms_accepted',
] as const;

export const STUDENT_IMPORT_MAX_BYTES = 1024 * 1024;
export const STUDENT_IMPORT_MAX_ROWS = 200;

const awardLabel = z.enum(COMMEMORATIVE_AWARD_LABELS, { errorMap: () => ({ message: 'Select a commemorative award.' }) });

const studentRow = z.object({
  first_name: memberNameSchema,
  last_name: z.string().trim().max(59, 'Name must be 59 characters or fewer.'),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().max(40, 'Phone number must be 40 characters or fewer').refine((value) => value.length === 0 || value.length >= 7, 'Enter a valid phone number'),
  professional_type: z.string().trim().refine((value) => value === 'Student', 'Only Student rows can be imported.'),
  organization: z.string().trim().min(2, 'Type of Professional Organization / Independent Professionals is required').max(200),
  photo_path: z.string(),
  address: z.string().trim().min(5, 'Enter at least 5 characters for the address.').max(1000, 'Address must be 1,000 characters or fewer.'),
  credentials: z.string().trim().max(5000),
  research_interests: z.string(),
  award_1: z.string().trim(),
  award_2: z.string().trim(),
  document_path: z.string(),
  terms_accepted: z.string().trim(),
}).strict().superRefine((value, ctx) => {
  const selected = [value.award_1, value.award_2].filter(Boolean);
  if (selected.length < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['award_1'], message: 'Select at least one commemorative award.' });
  }
  for (const field of ['award_1', 'award_2'] as const) {
    if (value[field] && !awardLabel.safeParse(value[field]).success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message: 'Select a commemorative award.' });
    }
  }
  if (new Set(selected).size !== selected.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['award_2'], message: 'Select each award only once.' });
  }
  if (!/^(yes|true|1)$/i.test(value.terms_accepted)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['terms_accepted'], message: 'Enter yes to accept the terms.' });
  }
});

export type StudentImportRowResult =
  | { row: number; email: string; status: 'created'; applicationCode: string }
  | { row: number; email: string; status: 'failed'; message: string };

export function studentImportTemplate(): Buffer {
  return toExcelSheet('Students', [...STUDENT_IMPORT_HEADERS], []);
}

function headerCells(row: SheetRow | undefined): string[] {
  const cells = (row?.cells ?? []).map((cell) => cell.trim());
  while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

function blankRow(cells: string[]): boolean {
  return cells.every((cell) => cell.trim() === '');
}

function spreadsheetText(value: string): string {
  const text = value.trim();
  // The workbook writer prefixes a text marker so Excel does not treat "+91…" as a formula.
  if (text.startsWith("'") && /^[=+\-@]/.test(text.slice(1))) return text.slice(1);
  return text;
}

function rowCells(row: SheetRow): Record<(typeof STUDENT_IMPORT_HEADERS)[number], string> {
  const cells = STUDENT_IMPORT_HEADERS.map((_, index) => spreadsheetText(row.cells[index] ?? ''));
  return Object.fromEntries(STUDENT_IMPORT_HEADERS.map((header, index) => [header, cells[index] ?? ''])) as Record<(typeof STUDENT_IMPORT_HEADERS)[number], string>;
}

function failure(row: number, email: string, message: string): StudentImportRowResult {
  return { row, email, status: 'failed', message };
}

/**
 * Creates one pending Student application per spreadsheet row.
 * Photo and document path columns are accepted and ignored. No session is issued.
 */
export async function importStudentWorkbook(workbook: Buffer, req: Request): Promise<{ rows: StudentImportRowResult[] }> {
  if (workbook.length === 0 || workbook.length > STUDENT_IMPORT_MAX_BYTES) {
    throw ApiError.unprocessable('Upload an Excel file under 1 MB.', [{ field: 'file', message: 'Upload an Excel file under 1 MB.' }]);
  }
  let sheet: SheetRow[];
  try {
    sheet = readFirstSheet(workbook);
  } catch (error) {
    const message = error instanceof WorkbookReadError ? error.message : 'This workbook could not be read.';
    throw ApiError.unprocessable(message, [{ field: 'file', message }]);
  }
  const header = headerCells(sheet[0]);
  if (header.length !== STUDENT_IMPORT_HEADERS.length || header.some((cell, index) => cell !== STUDENT_IMPORT_HEADERS[index])) {
    throw ApiError.unprocessable('Use the student import template.', [{ field: 'file', message: 'The first row must use the student import columns.' }]);
  }
  const dataRows = sheet.slice(1).filter((row) => !blankRow(row.cells));
  if (dataRows.length === 0) throw ApiError.unprocessable('The spreadsheet has no student rows.', [{ field: 'file', message: 'Add at least one student row.' }]);
  if (dataRows.length > STUDENT_IMPORT_MAX_ROWS) {
    throw ApiError.unprocessable('Import at most 200 students at a time.', [{ field: 'file', message: 'Import at most 200 students at a time.' }]);
  }

  const membershipPolicy = await currentMembershipPolicy();
  const seen = new Set<string>();
  const rows: StudentImportRowResult[] = [];
  for (const source of dataRows) {
    const cells = rowCells(source);
    const email = cells.email;
    const key = email ? normalizeEmail(email) : '';
    if (key && seen.has(key)) {
      rows.push(failure(source.row, email, 'This email is already in the spreadsheet.'));
      continue;
    }
    if (key) seen.add(key);
    const parsed = studentRow.safeParse(cells);
    if (!parsed.success) {
      rows.push(failure(source.row, email, parsed.error.issues.map((issue) => issue.message).join(' ')));
      continue;
    }
    const awards = [parsed.data.award_1, parsed.data.award_2].filter((award): award is (typeof COMMEMORATIVE_AWARD_LABELS)[number] => awardLabel.safeParse(award).success);
    const lastName = parsed.data.last_name;
    try {
      const created = await registerApplicant({
        firstName: parsed.data.first_name,
        ...(lastName ? { lastName } : {}),
        fullName: lastName ? `${parsed.data.first_name} ${lastName}` : parsed.data.first_name,
        email: normalizeEmail(parsed.data.email),
        ...(parsed.data.phone ? { phone: parsed.data.phone } : {}),
        professionalType: 'Student',
        institution: parsed.data.organization,
        communicationAddress: parsed.data.address,
        credentials: parsed.data.credentials,
        researchInterests: awards,
        documents: [],
        membershipPolicy,
      }, req);
      rows.push({ row: source.row, email: normalizeEmail(parsed.data.email), status: 'created', applicationCode: created.applicationCode });
    } catch (error) {
      if (error instanceof ApiError) {
        const message = error.errors[0]?.message || error.message;
        rows.push(failure(source.row, email, message));
        continue;
      }
      logger.error('Student import row failed', { row: source.row });
      rows.push(failure(source.row, email, 'This row could not be imported.'));
    }
  }
  return { rows };
}
