import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../config/database';
import { env } from '../config';
import { createApp } from '../app';
import { sha256, signAccessToken } from '../utils/security';
import { COMMEMORATIVE_AWARD_LABELS } from '../domain/award-nomination';
import { legacyMembershipPolicy } from '../domain/membership';
import { updateSettings } from '../services/settings.service';
import { toExcelSheet } from '../utils/excel-sheet';
import { STUDENT_IMPORT_HEADERS } from '../services/student-import.service';

const app = createApp();
const prefix = `student-import-${randomUUID()}-`;
const api = '/api/v1';
const headers = [...STUDENT_IMPORT_HEADERS];
const rajReddy = COMMEMORATIVE_AWARD_LABELS[7]!;
const visvesvaraya = COMMEMORATIVE_AWARD_LABELS[5]!;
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

function workbook(rows: string[][]): Buffer {
  return toExcelSheet('Students', headers, rows);
}

function studentRow(email: string, overrides: Partial<Record<(typeof STUDENT_IMPORT_HEADERS)[number], string>> = {}): string[] {
  const cells: Record<(typeof STUDENT_IMPORT_HEADERS)[number], string> = {
    first_name: 'Test',
    last_name: 'Student',
    email,
    phone: '+91 90000 00000',
    professional_type: 'Student',
    organization: 'EdTech',
    photo_path: 'uploads/photos/test-student-photo.png',
    address: 'Mock Test Campus, Sample City, Karnataka 560001, India',
    credentials: 'Mock test credentials for form automation only. Not genuine membership evidence.',
    research_interests: 'Award selection only. The website has no separate free-text research-interests field.',
    award_1: rajReddy,
    award_2: visvesvaraya,
    document_path: 'uploads/documents/test-student-mock-document.pdf',
    terms_accepted: 'yes',
    ...overrides,
  };
  return headers.map((header) => cells[header]);
}

async function session(userId: string) {
  const created = await prisma.session.create({ data: { userId, tokenHash: sha256(randomUUID()), expiresAt: new Date(Date.now() + 86400000) } });
  return signAccessToken({ sub: userId, role: 'ADMIN', sessionId: created.id });
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: prefix }, id: { not: adminId } }, select: { id: true } });
  const ids = users.map((user) => user.id);
  const applications = await prisma.membershipApplication.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: applications.map((item) => item.id) } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function applyPolicy() {
  await prisma.platformSetting.deleteMany({ where: { section: 'membership' } });
  await prisma.settingRevision.deleteMany({ where: { section: 'membership' } });
  await updateSettings(adminId, 'membership', 0, {
    ...legacyMembershipPolicy,
    requireCredential: true,
    referralCount: 0,
    referenceLetterCount: 0,
    applicationFeeEnabled: true,
  });
}

beforeAll(async () => {
  if (!isolatedTestDatabase()) throw new Error('Use isolated test MySQL');
  originalSettings = await prisma.platformSetting.findMany({ where: { section: 'membership' } });
  originalRevisions = await prisma.settingRevision.findMany({ where: { section: 'membership' } });
  const admin = await prisma.user.create({ data: { fullName: 'Student Import Admin', email: `${prefix}admin@example.test`, role: 'ADMIN', status: 'ACTIVE' } });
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

describe('student spreadsheet import', () => {
  it('creates a pending Student from the sample columns and reports the other rows', async () => {
    const email = `${prefix}good@example.test`;
    const noLastName = `${prefix}nolast@example.test`;
    const noPhone = `${prefix}nophone@example.test`;
    const file = workbook([
      studentRow(email),
      studentRow(noLastName, { first_name: 'Only', last_name: '' }),
      studentRow(noPhone, { phone: '' }),
      studentRow(`${prefix}shortphone@example.test`, { phone: '12345' }),
      studentRow(`${prefix}award@example.test`, { award_1: 'Not an award', award_2: '' }),
      studentRow(email.toUpperCase()),
      studentRow(`${prefix}terms@example.test`, { terms_accepted: 'no' }),
      studentRow(`${prefix}other@example.test`, { professional_type: 'Psychologist' }),
    ]);
    const imported = await request(app).post(`${api}/admin/students/import`).set('Authorization', `Bearer ${token}`).attach('file', file, { filename: 'students.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(imported.status).toBe(200);
    expect(imported.headers['set-cookie']).toBeUndefined();
    expect(imported.body.data.rows.map((row: { status: string }) => row.status)).toEqual(['created', 'created', 'created', 'failed', 'failed', 'failed', 'failed', 'failed']);
    expect(imported.body.data.rows[3].message).toContain('valid phone');
    expect(imported.body.data.rows[4].message).toContain('commemorative award');
    expect(imported.body.data.rows[5].message).toContain('spreadsheet');
    expect(imported.body.data.rows[6].message).toContain('terms');
    expect(imported.body.data.rows[7].message).toContain('Only Student');
    expect(imported.body.data.rows[0].applicationCode).toEqual(expect.any(String));

    const user = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { memberProfile: { include: { credentials: true, interests: true } }, membershipApplication: true },
    });
    expect(user.fullName).toBe('Test Student');
    expect(user.lastName).toBe('Student');
    const singleName = await prisma.user.findUniqueOrThrow({ where: { email: noLastName } });
    expect(singleName).toMatchObject({ fullName: 'Only', firstName: 'Only', lastName: null, role: 'APPLICANT', status: 'PENDING' });
    const withoutPhone = await prisma.user.findUniqueOrThrow({ where: { email: noPhone }, include: { memberProfile: true } });
    expect(withoutPhone).toMatchObject({ fullName: 'Test Student', lastName: 'Student', role: 'APPLICANT', status: 'PENDING' });
    expect(withoutPhone.memberProfile?.phone).toBeNull();
    expect(user.role).toBe('APPLICANT');
    expect(user.status).toBe('PENDING');
    expect(user.memberProfile?.professionalType).toBe('Student');
    expect(user.memberProfile?.institution).toBe('EdTech');
    expect(user.memberProfile?.phone).toBe('+91 90000 00000');
    expect(user.memberProfile?.communicationAddress).toContain('Sample City');
    expect(user.memberProfile?.biography).toContain('Mock test credentials');
    expect(user.memberProfile?.avatarFileId).toBeNull();
    expect(user.memberProfile?.credentials).toEqual([]);
    expect(user.memberProfile?.interests.map((interest) => interest.name).sort()).toEqual([rajReddy, visvesvaraya].sort());
    expect(JSON.stringify(user)).not.toContain('uploads/photos');
    expect(JSON.stringify(user)).not.toContain('uploads/documents');
    expect(JSON.stringify(user)).not.toContain('free-text research-interests');
    expect(await prisma.user.count({ where: { email: { in: [`${prefix}award@example.test`, `${prefix}terms@example.test`, `${prefix}other@example.test`, `${prefix}shortphone@example.test`] } } })).toBe(0);

    const approved = await request(app).post(`${api}/admin/members/${user.membershipApplication!.id}/approve`).set('Authorization', `Bearer ${token}`).send({});
    expect(approved.status).toBe(200);
  });

  it('rejects a workbook that does not match the template before creating anyone', async () => {
    const before = await prisma.user.count({ where: { email: { startsWith: prefix } } });
    const anonymous = await request(app).post(`${api}/admin/students/import`).attach('file', workbook([studentRow(`${prefix}anon@example.test`)]), { filename: 'students.xlsx' });
    expect(anonymous.status).toBe(401);
    const wrongHeader = await request(app).post(`${api}/admin/students/import`).set('Authorization', `Bearer ${token}`).attach('file', toExcelSheet('Students', ['email'], [['a@example.test']]), { filename: 'students.xlsx' });
    expect(wrongHeader.status).toBe(422);
    const empty = await request(app).post(`${api}/admin/students/import`).set('Authorization', `Bearer ${token}`).attach('file', workbook([]), { filename: 'students.xlsx' });
    expect(empty.status).toBe(422);
    expect(empty.body.message).toContain('no student');
    const namedWrong = await request(app).post(`${api}/admin/students/import`).set('Authorization', `Bearer ${token}`).attach('file', workbook([studentRow(`${prefix}named@example.test`)]), { filename: 'students.csv' });
    expect(namedWrong.status).toBe(422);
    const tooMany = workbook(Array.from({ length: 201 }, (_, index) => studentRow(`${prefix}${index}@example.test`)));
    const overLimit = await request(app).post(`${api}/admin/students/import`).set('Authorization', `Bearer ${token}`).attach('file', tooMany, { filename: 'students.xlsx' });
    expect(overLimit.status).toBe(422);
    expect(overLimit.body.message).toContain('200');
    expect(await prisma.user.count({ where: { email: { startsWith: prefix } } })).toBe(before);
  });
});
