import type { Request } from 'express';
import { z } from 'zod';
import { AWARD_NOMINEE_TYPE } from '../domain/membership';
import { AWARD_NOMINATION_EXPORT_HEADERS } from './award-nomination.service';
import { ApiError } from '../utils/ApiError';
import { readFirstSheet, WorkbookReadError, type SheetRow } from '../utils/excel-sheet';
import { logger } from '../utils/logger';
import { registerApplicant } from './auth.service';
import { currentMembershipPolicy } from './membership-policy.service';
import { normalizeEmail } from './otp.service';

export const AWARD_NOMINEE_IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const AWARD_NOMINEE_IMPORT_MAX_ROWS = 500;

const headers = AWARD_NOMINATION_EXPORT_HEADERS;
type Header = (typeof headers)[number];
const column = Object.fromEntries(headers.map((header, index) => [header, index])) as Record<Header, number>;

export type AwardNomineeImportRowResult =
  | { row: number; email: string; status: 'created'; applicationCode: string }
  | { row: number; email: string; status: 'failed'; message: string };

const emailSchema = z.string().trim().email('Enter a valid email address for the nominee.');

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

function cell(row: SheetRow, header: Header): string {
  const index = column[header] ?? -1;
  return spreadsheetText(index < 0 ? '' : (row.cells[index] ?? ''));
}

function failure(row: number, email: string, message: string): AwardNomineeImportRowResult {
  return { row, email, status: 'failed', message };
}

function nomineeNames(value: string): { fullName: string; firstName: string; lastName?: string } | string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Enter the nominee name.';
  if (parts.length === 1) {
    const only = parts[0]!;
    if (only.length < 2 || only.length > 59) return 'Enter a nominee name of 2–59 characters.';
    return { fullName: only, firstName: only };
  }
  const lastName = parts[parts.length - 1]!;
  const firstName = parts.slice(0, -1).join(' ');
  if (firstName.length > 59 || lastName.length > 59) return 'Each part of the nominee name must be 59 characters or fewer.';
  const fullName = `${firstName} ${lastName}`;
  if (fullName.length > 120) return 'Nominee name must be 120 characters or fewer.';
  return { fullName, firstName, lastName };
}

function credentialsText(award: string, qualification: string, designation: string, specialisation: string, years: string): string {
  const parts = [
    qualification,
    designation,
    specialisation ? `Specialisation: ${specialisation}` : '',
    years ? `Years of contribution: ${years}` : '',
    award ? `Nominated for ${award}.` : 'Award nomination.',
  ].map((part) => part.trim()).filter(Boolean);
  const text = parts.join(' ');
  return (text.length >= 10 ? text : `${text} Award nomination.`).slice(0, 5000);
}

/**
 * Creates one pending Award Nominee application per spreadsheet row.
 * The workbook is the award-nomination Excel export. Nomination rows are not changed.
 * No registration fee is recorded.
 */
export async function importAwardNomineeWorkbook(workbook: Buffer, req: Request): Promise<{ rows: AwardNomineeImportRowResult[] }> {
  if (workbook.length === 0 || workbook.length > AWARD_NOMINEE_IMPORT_MAX_BYTES) {
    throw ApiError.unprocessable('Upload an Excel file under 2 MB.', [{ field: 'file', message: 'Upload an Excel file under 2 MB.' }]);
  }
  let sheet: SheetRow[];
  try {
    sheet = readFirstSheet(workbook);
  } catch (error) {
    const message = error instanceof WorkbookReadError ? error.message : 'This workbook could not be read.';
    throw ApiError.unprocessable(message, [{ field: 'file', message }]);
  }
  const header = headerCells(sheet[0]);
  if (header.length !== headers.length || header.some((cell, index) => cell !== headers[index])) {
    throw ApiError.unprocessable('Use the award nomination Excel export.', [{ field: 'file', message: 'The first row must match the nomination Excel columns.' }]);
  }
  const dataRows = sheet.slice(1).filter((row) => !blankRow(row.cells));
  if (dataRows.length === 0) throw ApiError.unprocessable('The spreadsheet has no nomination rows.', [{ field: 'file', message: 'Add at least one nomination row.' }]);
  if (dataRows.length > AWARD_NOMINEE_IMPORT_MAX_ROWS) {
    throw ApiError.unprocessable('Import at most 500 nominees at a time.', [{ field: 'file', message: 'Import at most 500 nominees at a time.' }]);
  }

  const membershipPolicy = await currentMembershipPolicy();
  const seen = new Set<string>();
  const rows: AwardNomineeImportRowResult[] = [];
  for (const source of dataRows) {
    const email = cell(source, 'Nominee email');
    const key = email ? normalizeEmail(email) : '';
    if (key && seen.has(key)) {
      rows.push(failure(source.row, email, 'This email is already in the spreadsheet. One membership application is created per email.'));
      continue;
    }
    if (key) seen.add(key);
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      rows.push(failure(source.row, email, parsedEmail.error.issues[0]?.message ?? 'Enter a valid email address for the nominee.'));
      continue;
    }
    const names = nomineeNames(cell(source, 'Nominee name'));
    if (typeof names === 'string') {
      rows.push(failure(source.row, email, names));
      continue;
    }
    const institution = cell(source, 'Institution');
    if (institution.length < 2) {
      rows.push(failure(source.row, email, 'Enter the institution or organisation.'));
      continue;
    }
    if (institution.length > 191) {
      rows.push(failure(source.row, email, 'Institution must be 191 characters or fewer.'));
      continue;
    }
    const phone = cell(source, 'Nominee phone');
    if (phone.length > 40) {
      rows.push(failure(source.row, email, 'Phone number must be 40 characters or fewer.'));
      continue;
    }
    const country = cell(source, 'Country of residence').slice(0, 120);
    const address = country.length >= 5 ? country : `${institution}, ${country}`.trim();
    const award = cell(source, 'Award');
    const orcid = cell(source, 'ORCID').slice(0, 200);
    try {
      const created = await registerApplicant({
        firstName: names.firstName,
        lastName: names.lastName,
        fullName: names.fullName,
        email: normalizeEmail(parsedEmail.data),
        phone: phone || undefined,
        professionalType: AWARD_NOMINEE_TYPE,
        institution,
        country: country || undefined,
        communicationAddress: address.length >= 5 ? address.slice(0, 1000) : null,
        credentials: credentialsText(award, cell(source, 'Qualification'), cell(source, 'Designation'), cell(source, 'Specialisation'), cell(source, 'Years of contribution')),
        education: cell(source, 'Qualification').slice(0, 5000),
        orcid: orcid || null,
        researchInterests: [award || 'Award nomination'],
        documents: [],
        membershipPolicy,
        submissionNote: 'Imported from an award nomination. Registration fee is not required.',
      }, req);
      rows.push({ row: source.row, email: normalizeEmail(parsedEmail.data), status: 'created', applicationCode: created.applicationCode });
    } catch (error) {
      if (error instanceof ApiError) {
        const message = error.statusCode === 409 ? error.message : (error.errors[0]?.message || error.message);
        rows.push(failure(source.row, email, message));
        continue;
      }
      logger.error('Award nominee import row failed', { row: source.row });
      rows.push(failure(source.row, email, 'This row could not be imported.'));
    }
  }
  return { rows };
}
