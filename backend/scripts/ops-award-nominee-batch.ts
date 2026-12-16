/**
 * One-off production batch: upsert award nominations, ensure Award Nominee
 * membership rows, approve them (sends membership mail), and send nominee notices.
 *
 * Skips rows without email. Does not seed or reset the database.
 *
 * Usage (on the API host, from backend/):
 *   OPS_BATCH_FILE=./scripts/ops-data/award-nominees-5.json npx tsx scripts/ops-award-nominee-batch.ts
 *   OPS_DRY_RUN=1 ...  # report only
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { prisma } from '../config/database';
import { awardLabel, AWARD_DIVISIONS, DISCIPLINARY_AWARDS } from '../domain/award-nomination';
import { AWARD_NOMINEE_TYPE } from '../domain/membership';
import { normalizeEmail } from '../services/otp.service';
import { currentMembershipPolicy } from '../services/membership-policy.service';
import { registerApplicant } from '../services/auth.service';
import { approveMember } from '../services/platform.service';
import { emailAwardNominee } from '../services/award-nomination.service';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';

type Division = (typeof AWARD_DIVISIONS)[number];

type BatchRow = {
  sno: number;
  name: string;
  email: string;
  phone: string;
  award: string;
  category: string;
};

const CEREMONY = 'second-international';
const PLACEHOLDER = 'Recorded from administrator award-nominee batch (Award Nominees 5). Full nomination dossier to be completed as needed.';
const INSTITUTION = 'IFSMHP Award Nominee';
const dryRun = process.env.OPS_DRY_RUN === '1' || process.env.OPS_DRY_RUN === 'true';

const awardByLabel = new Map(DISCIPLINARY_AWARDS.map(([code, label]) => [label.toLowerCase(), code]));
awardByLabel.set('prof. c.n.r rao', 'CNR_RAO');
awardByLabel.set('prof. c.n.r. rao award', 'CNR_RAO');
awardByLabel.set('prof. c. n. r. rao', 'CNR_RAO');

function mapAward(label: string): string {
  const key = label.trim().toLowerCase().replace(/\s+/g, ' ');
  const withAward = key.endsWith('award') ? key : `${key} award`;
  const code = awardByLabel.get(key) ?? awardByLabel.get(withAward);
  if (!code) throw new Error(`Unknown award label: ${label}`);
  return code;
}

function mapDivision(category: string): Division {
  const text = category.toLowerCase();
  if (text.includes('distinguished') || text.includes('senior')) return 'DISTINGUISHED_FELLOWS';
  if (text.includes('rising') || text.includes('young')) return 'RISING_ACHIEVERS';
  if (text.includes('excellence') || text.includes('mid')) return 'EXCELLENCE';
  throw new Error(`Unknown category: ${category}`);
}

function nomineeNames(value: string): { fullName: string; firstName: string; lastName?: string } {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return { fullName: parts[0]!, firstName: parts[0]! };
  const lastName = parts[parts.length - 1]!;
  const firstName = parts.slice(0, -1).join(' ');
  return { fullName: `${firstName} ${lastName}`, firstName, lastName };
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '').trim();
  if (!digits) return '+910000000000';
  if (digits.startsWith('+')) return digits.slice(0, 30);
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith('91') && digits.length === 12) return `+${digits}`;
  return `+${digits}`.slice(0, 30);
}

function fakeRequest(): Request {
  return {
    ip: '127.0.0.1',
    get: () => 'ops-award-nominee-batch',
    path: '/ops/award-nominee-batch',
  } as unknown as Request;
}

function referenceFor(id: string) {
  return `AWD-2026-${id.slice(-8).toUpperCase()}`;
}

async function upsertNomination(row: BatchRow, awardCode: string, division: Division) {
  const email = normalizeEmail(row.email);
  const phone = normalizePhone(row.phone);
  const existing = await prisma.awardNomination.findUnique({
    where: {
      ceremonySlug_nomineeEmailNormalized_awardCode: {
        ceremonySlug: CEREMONY,
        nomineeEmailNormalized: email,
        awardCode,
      },
    },
  });
  const details = {
    awardName: awardLabel(awardCode),
    division,
    nomineeName: row.name.trim(),
    dateOfBirth: existing?.dateOfBirth || 'Not provided',
    nationality: existing?.nationality || 'Indian',
    qualification: existing?.qualification || 'Not provided',
    designation: existing?.designation || 'Award Nominee',
    institution: existing?.institution && existing.institution !== INSTITUTION ? existing.institution : INSTITUTION,
    specialisation: existing?.specialisation || '',
    yearsOfContribution: existing?.yearsOfContribution || 'Not provided',
    countryOfResidence: existing?.countryOfResidence || 'India',
    nomineeEmail: email,
    nomineePhone: phone,
    orcid: existing?.orcid ?? null,
    careerOverview: existing?.careerOverview?.startsWith('Recorded from administrator') === false && existing?.careerOverview
      ? existing.careerOverview
      : PLACEHOLDER,
    principalContributions: existing?.principalContributions || '',
    impact: existing?.impact || '',
    leadership: existing?.leadership || '',
    majorAwards: existing?.majorAwards?.startsWith('Recorded from administrator') === false && existing?.majorAwards
      ? existing.majorAwards
      : PLACEHOLDER,
    publications: existing?.publications || '',
    patents: existing?.patents || '',
    projects: existing?.projects?.startsWith('Recorded from administrator') === false && existing?.projects
      ? existing.projects
      : PLACEHOLDER,
    institutionsEstablished: existing?.institutionsEstablished || '',
    societalImpact: existing?.societalImpact || '',
    statement: existing?.statement || '',
    nominationType: existing?.nominationType || 'INSTITUTIONAL',
    nominatorName: existing?.nominatorName || 'IFSMHP Administration',
    nominatorDesignation: existing?.nominatorDesignation || 'Administrator',
    nominatorInstitution: existing?.nominatorInstitution || 'IFSMHP',
    nominatorEmail: existing?.nominatorEmail || 'admin@ifsmhp.com',
    nominatorPhone: existing?.nominatorPhone || '+910000000000',
    relationship: existing?.relationship || 'Administrator award-nominee batch',
    checklistCv: existing?.checklistCv ?? false,
    checklistStatement: existing?.checklistStatement ?? false,
    checklistEvidence: existing?.checklistEvidence ?? false,
    checklistHonours: existing?.checklistHonours ?? false,
    checklistRecommendation: existing?.checklistRecommendation ?? false,
    checklistPhotograph: existing?.checklistPhotograph ?? false,
    checklistConsent: true,
    declaredAt: existing?.declaredAt ?? new Date(),
  };

  if (dryRun) {
    return { id: existing?.id ?? 'dry-run', reference: existing?.reference ?? 'dry-run', created: !existing, updated: Boolean(existing) };
  }

  if (existing) {
    const saved = await prisma.awardNomination.update({ where: { id: existing.id }, data: details });
    return { id: saved.id, reference: saved.reference, created: false, updated: true };
  }

  const created = await prisma.awardNomination.create({
    data: {
      ceremonySlug: CEREMONY,
      nomineeEmailNormalized: email,
      awardCode,
      reference: `AWD-2026-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`,
      ...details,
    },
  });
  const saved = await prisma.awardNomination.update({
    where: { id: created.id },
    data: { reference: referenceFor(created.id) },
  });
  return { id: saved.id, reference: saved.reference, created: true, updated: false };
}

async function ensureMember(row: BatchRow, awardName: string, adminId: string) {
  const email = normalizeEmail(row.email);
  const existing = await prisma.user.findUnique({
    where: { email },
    include: { membershipApplication: true, memberProfile: true },
  });
  if (existing && !existing.deletedAt) {
    return {
      userId: existing.id,
      applicationId: existing.membershipApplication?.id ?? null,
      status: existing.membershipApplication?.status ?? null,
      role: existing.role,
      memberCreated: false,
      note: existing.membershipApplication
        ? `existing application ${existing.membershipApplication.status}`
        : 'user exists without application',
    };
  }

  if (dryRun) {
    return { userId: 'dry-run', applicationId: 'dry-run', status: 'PENDING', role: 'APPLICANT', memberCreated: true, note: 'would create Award Nominee' };
  }

  const names = nomineeNames(row.name);
  const policy = await currentMembershipPolicy();
  const created = await registerApplicant({
    firstName: names.firstName,
    lastName: names.lastName,
    fullName: names.fullName,
    email,
    phone: normalizePhone(row.phone) || undefined,
    professionalType: AWARD_NOMINEE_TYPE,
    institution: INSTITUTION,
    country: 'India',
    communicationAddress: 'India',
    credentials: `Nominated for ${awardName}. ${PLACEHOLDER}`.slice(0, 5000),
    education: '',
    orcid: null,
    researchInterests: [awardName],
    documents: [],
    membershipPolicy: policy,
    submissionNote: 'Imported from Award Nominees 5 batch. Registration fee is not required.',
  }, fakeRequest());

  void adminId;
  return {
    userId: created.user.id,
    applicationId: created.applicationId,
    status: created.status,
    role: 'APPLICANT',
    memberCreated: true,
    note: `created ${created.applicationCode}`,
  };
}

async function main() {
  const file = process.env.OPS_BATCH_FILE ?? join(process.cwd(), 'scripts/ops-data/award-nominees-5.json');
  const rows = JSON.parse(readFileSync(file, 'utf8')) as BatchRow[];
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', deletedAt: null }, orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('No administrator user found to attribute approvals.');

  console.log(JSON.stringify({ dryRun, rows: rows.length, adminEmail: admin.email, ceremony: CEREMONY }));

  const results: unknown[] = [];
  for (const row of rows) {
    const outcome: Record<string, unknown> = { sno: row.sno, email: normalizeEmail(row.email), name: row.name };
    try {
      if (!row.email.trim()) {
        outcome.status = 'skipped';
        outcome.reason = 'missing email';
        results.push(outcome);
        continue;
      }
      const awardCode = mapAward(row.award);
      const division = mapDivision(row.category);
      const nomination = await upsertNomination(row, awardCode, division);
      outcome.nomination = nomination;

      const member = await ensureMember(row, awardLabel(awardCode), admin.id);
      outcome.member = member;

      if (member.applicationId && member.status && ['PENDING', 'UNDER_REVIEW', 'REJECTED'].includes(member.status)) {
        if (dryRun) {
          outcome.approval = { wouldApprove: true };
        } else {
          const approved = await approveMember(member.applicationId, admin.id, 'Approved from Award Nominees 5 batch.');
          outcome.approval = {
            memberId: approved.memberId,
            emailSent: approved.emailSent,
            emailError: approved.emailError,
          };
        }
      } else if (member.status === 'APPROVED') {
        outcome.approval = { skipped: true, reason: 'already approved' };
      } else {
        outcome.approval = { skipped: true, reason: member.note };
      }

      if (dryRun) {
        outcome.nomineeNotice = { wouldSend: !nomination.created ? 'check existing nomineeEmailSentAt' : true };
      } else {
        const fresh = await prisma.awardNomination.findUniqueOrThrow({ where: { id: nomination.id } });
        if (fresh.nomineeEmailSentAt) {
          outcome.nomineeNotice = { skipped: true, reason: 'already sent', at: fresh.nomineeEmailSentAt };
        } else {
          const notice = await emailAwardNominee(fresh.id, admin.id);
          outcome.nomineeNotice = notice;
        }
      }
      outcome.status = 'ok';
    } catch (error) {
      outcome.status = 'failed';
      outcome.error = error instanceof ApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);
      logger.error('Award nominee batch row failed', { sno: row.sno });
    }
    results.push(outcome);
    console.log(JSON.stringify(outcome));
  }

  const summary = {
    dryRun,
    ok: results.filter((r) => (r as { status?: string }).status === 'ok').length,
    failed: results.filter((r) => (r as { status?: string }).status === 'failed').length,
    skipped: results.filter((r) => (r as { status?: string }).status === 'skipped').length,
  };
  console.log(JSON.stringify({ summary }));
  await prisma.$disconnect();
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
