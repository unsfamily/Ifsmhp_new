import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../config/database';
import { env } from '../config';
import { createApp } from '../app';
import { sha256, signAccessToken } from '../utils/security';
import { AWARD_NOMINATION_EXPORT_HEADERS } from '../services/award-nomination.service';
import { COMMEMORATIVE_AWARD_LABELS } from '../domain/award-nomination';
import { AWARD_NOMINEE_TYPE, legacyMembershipPolicy } from '../domain/membership';
import { updateSettings } from '../services/settings.service';
import { toExcelSheet } from '../utils/excel-sheet';

const app = createApp();
const prefix = `award-nominee-${randomUUID()}-`;
const api = '/api/v1';
const headers = [...AWARD_NOMINATION_EXPORT_HEADERS];
let adminId = '';
let token = '';
let originalSettings: Awaited<ReturnType<typeof prisma.platformSetting.findMany>> = [];
let originalRevisions: Awaited<ReturnType<typeof prisma.settingRevision.findMany>> = [];

function isolatedTestDatabase(): boolean {
  try {
    const url = new URL(env.DATABASE_URL);
    return ['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_test');
  } catch {
    return false;
  }
}

function nominationRow(email: string, overrides: Partial<Record<(typeof AWARD_NOMINATION_EXPORT_HEADERS)[number], string>> = {}): string[] {
  const cells: Record<(typeof AWARD_NOMINATION_EXPORT_HEADERS)[number], string> = {
    Reference: 'AWD-2026-TEST',
    Award: 'Dr. Amartya Sen Award',
    'Award code': 'AMARTYA_SEN',
    Division: 'Young — Rising Achievers (Emerging Contribution)',
    'Nomination type': 'Colleague nomination',
    'Nominee name': 'Kanishk Tiwari',
    'Nominee email': email,
    'Nominee phone': '+919876543210',
    'Date of birth': '1 January 2000',
    Nationality: 'Indian',
    'Country of residence': 'India',
    Qualification: 'MSc Psychology',
    Designation: 'Researcher',
    Institution: 'Imaggar Technologies',
    Specialisation: 'Behavioural science',
    'Years of contribution': '5',
    ORCID: '0000-0002-1825-0097',
    'Career overview': 'Career overview',
    'Principal contributions': '',
    Impact: '',
    Leadership: '',
    'Major awards': '',
    Publications: '',
    Patents: '',
    Projects: '',
    'Institutions established': '',
    'Societal impact': '',
    Statement: '',
    'Nominator name': 'Yaseen Shaikh',
    'Nominator designation': 'Director',
    'Nominator institution': 'Azam Campus',
    'Nominator email': `${prefix}nominator@example.test`,
    'Nominator phone': '+919876543211',
    Relationship: 'Colleague',
    'CV included': 'Yes',
    'Statement included': 'No',
    'Evidence included': 'No',
    'Honours included': 'No',
    'Recommendation included': 'No',
    'Photograph included': 'Yes',
    'Consent confirmed': 'Yes',
    'Declared at': '2026-12-05T00:00:00.000Z',
    'Acknowledgement sent at': '',
    'Submitted at': '2026-12-05T00:00:00.000Z',
    'Updated at': '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
  return headers.map((header) => cells[header]);
}

function workbook(rows: string[][]): Buffer {
  return toExcelSheet('Award nominations', headers, rows);
}

async function session(userId: string) {
  const created = await prisma.session.create({ data: { userId, tokenHash: sha256(randomUUID()), expiresAt: new Date(Date.now() + 86400000) } });
  return signAccessToken({ sub: userId, role: 'ADMIN', sessionId: created.id });
}

async function savedNomination(email: string, reference: string) {
  return prisma.awardNomination.create({
    data: {
      ceremonySlug: 'second-international',
      reference,
      awardCode: 'AMARTYA_SEN',
      awardName: 'Dr. Amartya Sen Award',
      division: 'RISING_ACHIEVERS',
      nomineeName: 'Kanishk Tiwari',
      dateOfBirth: '1 January 2000',
      nationality: 'Indian',
      qualification: 'MSc Psychology',
      designation: 'Researcher',
      institution: 'Imaggar Technologies',
      specialisation: 'Behavioural science',
      yearsOfContribution: '5',
      countryOfResidence: 'India',
      nomineeEmail: email,
      nomineeEmailNormalized: email,
      nomineePhone: '+919876543210',
      orcid: '0000-0002-1825-0097',
      careerOverview: 'Career overview',
      principalContributions: '',
      impact: '',
      leadership: '',
      majorAwards: '',
      publications: '',
      patents: '',
      projects: '',
      institutionsEstablished: '',
      societalImpact: '',
      statement: '',
      nominationType: 'COLLEAGUE',
      nominatorName: 'Yaseen Shaikh',
      nominatorDesignation: 'Director',
      nominatorInstitution: 'Azam Campus',
      nominatorEmail: `${prefix}nominator@example.test`,
      nominatorPhone: '+919876543211',
      relationship: 'Colleague',
      checklistCv: true,
      checklistStatement: false,
      checklistEvidence: false,
      checklistHonours: false,
      checklistRecommendation: false,
      checklistPhotograph: true,
      checklistConsent: true,
      declaredAt: new Date('2026-12-05T00:00:00.000Z'),
    },
  });
}

async function cleanup() {
  const nominations = await prisma.awardNomination.findMany({ where: { nomineeEmail: { startsWith: prefix } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { entityId: { in: nominations.map((row) => row.id) } } });
  await prisma.awardNomination.deleteMany({ where: { id: { in: nominations.map((row) => row.id) } } });
  const users = await prisma.user.findMany({ where: { email: { startsWith: prefix }, id: { not: adminId } }, select: { id: true } });
  const ids = users.map((user) => user.id);
  const applications = await prisma.membershipApplication.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: [...ids, adminId] }, action: 'AwardNomineeImported' }, { entityId: { in: applications.map((item) => item.id) } }, { actorId: { in: ids } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function applyPolicy() {
  await prisma.platformSetting.deleteMany({ where: { section: 'membership' } });
  await prisma.settingRevision.deleteMany({ where: { section: 'membership' } });
  await updateSettings(adminId, 'membership', 0, {
    ...legacyMembershipPolicy,
    requireCredential: true,
    referralCount: 1,
    referenceLetterCount: 1,
    applicationFeeEnabled: true,
    applicationFee: '100.00',
  });
}

beforeAll(async () => {
  if (!isolatedTestDatabase()) throw new Error('Use isolated test MySQL');
  originalSettings = await prisma.platformSetting.findMany({ where: { section: 'membership' } });
  originalRevisions = await prisma.settingRevision.findMany({ where: { section: 'membership' } });
  const admin = await prisma.user.create({ data: { fullName: 'Nominee Import Admin', email: `${prefix}admin@example.test`, role: 'ADMIN', status: 'ACTIVE' } });
  adminId = admin.id;
  token = await session(adminId);
});

beforeEach(async () => {
  if (!isolatedTestDatabase()) return;
  await cleanup();
  await applyPolicy();
});

afterAll(async () => {
  if (!isolatedTestDatabase()) return;
  await cleanup();
  await prisma.platformSetting.deleteMany({ where: { section: 'membership' } });
  await prisma.settingRevision.deleteMany({ where: { section: 'membership' } });
  if (originalSettings.length) await prisma.platformSetting.createMany({ data: originalSettings });
  if (originalRevisions.length) await prisma.settingRevision.createMany({ data: originalRevisions });
  await prisma.auditLog.deleteMany({ where: { actorId: adminId } });
  await prisma.notification.deleteMany({ where: { userId: adminId } });
  await prisma.adminEmailJob.deleteMany({ where: { userId: adminId } });
  await prisma.session.deleteMany({ where: { userId: adminId } });
  await prisma.user.delete({ where: { id: adminId } });
  await prisma.$disconnect();
});

describe('award nominee spreadsheet import', () => {
  it('creates a pending fee-free application from the nomination export and leaves the nomination in place', async () => {
    const email = `${prefix}good@example.test`;
    const reference = `AWD-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await savedNomination(email, reference);
    const file = workbook([
      nominationRow(email),
      nominationRow(email.toUpperCase()),
      nominationRow(`${prefix}blank@example.test`, { Institution: '' }),
      nominationRow('not-an-email'),
    ]);
    const imported = await request(app).post(`${api}/admin/members/import-award-nominees`).set('Authorization', `Bearer ${token}`).attach('file', file, { filename: 'ifsmhp-award-nominations.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(imported.status, JSON.stringify(imported.body)).toBe(200);
    expect(imported.body.data.rows.map((row: { status: string }) => row.status)).toEqual(['created', 'failed', 'failed', 'failed']);
    expect(imported.body.data.rows[1].message).toContain('spreadsheet');
    expect(imported.body.data.rows[2].message).toContain('institution');
    expect(imported.body.data.rows[3].message).toContain('email');

    const nomination = await prisma.awardNomination.findUniqueOrThrow({ where: { reference } });
    expect(nomination.nomineeEmail).toBe(email);
    expect(nomination.awardName).toBe('Dr. Amartya Sen Award');

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { memberProfile: { include: { interests: true } }, membershipApplication: { include: { charges: true, histories: true } } },
    });
    expect(user.role).toBe('APPLICANT');
    expect(user.status).toBe('PENDING');
    expect(user.fullName).toBe('Kanishk Tiwari');
    expect(user.memberProfile?.professionalType).toBe(AWARD_NOMINEE_TYPE);
    expect(user.memberProfile?.institution).toBe('Imaggar Technologies');
    expect(user.memberProfile?.phone).toBe('+919876543210');
    expect(user.memberProfile?.orcid).toBe('0000-0002-1825-0097');
    expect(user.memberProfile?.interests.map((interest) => interest.name)).toEqual(['Dr. Amartya Sen Award']);
    expect(user.membershipApplication?.charges).toEqual([]);
    expect(user.membershipApplication?.histories[0]?.note).toContain('Registration fee is not required');
    expect(await prisma.user.count({ where: { email: { in: [`${prefix}blank@example.test`, 'not-an-email'] } } })).toBe(0);

    const approved = await request(app).post(`${api}/admin/members/${user.membershipApplication!.id}/approve`).set('Authorization', `Bearer ${token}`).send({});
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);

    const again = await request(app).post(`${api}/admin/members/import-award-nominees`).set('Authorization', `Bearer ${token}`).attach('file', workbook([nominationRow(email)]), { filename: 'ifsmhp-award-nominations.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(again.status).toBe(200);
    expect(again.body.data.rows[0].status).toBe('failed');
    expect(again.body.data.rows[0].message).toContain('already exists');
    expect(await prisma.awardNomination.count({ where: { reference } })).toBe(1);
  });

  it('rejects a workbook that is not the nomination export and rejects public registration as an award nominee', async () => {
    const before = await prisma.awardNomination.count();
    const anonymous = await request(app).post(`${api}/admin/members/import-award-nominees`).attach('file', workbook([nominationRow(`${prefix}anon@example.test`)]), { filename: 'nominations.xlsx' });
    expect(anonymous.status).toBe(401);
    const wrongHeader = await request(app).post(`${api}/admin/members/import-award-nominees`).set('Authorization', `Bearer ${token}`).attach('file', toExcelSheet('Students', ['email'], [['a@example.test']]), { filename: 'nominations.xlsx' });
    expect(wrongHeader.status).toBe(422);
    expect(wrongHeader.body.message).toContain('nomination Excel');
    const empty = await request(app).post(`${api}/admin/members/import-award-nominees`).set('Authorization', `Bearer ${token}`).attach('file', workbook([]), { filename: 'nominations.xlsx' });
    expect(empty.status).toBe(422);
    expect(empty.body.message).toContain('no nomination');
    expect(await prisma.awardNomination.count()).toBe(before);
    expect(await prisma.user.count({ where: { email: { startsWith: prefix }, id: { not: adminId } } })).toBe(0);

    const registered = await request(app).post(`${api}/auth/otp/request`).send({
      purpose: 'REGISTER',
      fullName: 'Award Nominee',
      firstName: 'Award',
      lastName: 'Nominee',
      email: `${prefix}public@example.test`,
      professionalType: AWARD_NOMINEE_TYPE,
      institution: 'Imaggar Technologies',
      credentials: 'Award nomination credentials for a public form.',
      researchInterests: [COMMEMORATIVE_AWARD_LABELS[0]],
      agreeTerms: true,
    });
    expect(registered.status).toBe(422);
    expect(JSON.stringify(registered.body)).toContain('professional type');
    expect(await prisma.user.findUnique({ where: { email: `${prefix}public@example.test` } })).toBeNull();
  });
});
