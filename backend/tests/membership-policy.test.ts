import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.setConfig({ testTimeout: 20000, hookTimeout: 20000 });
const codes = vi.hoisted(() => new Map<string, string>());
vi.mock('../services/mail.service', () => ({ sendOtpEmail: vi.fn(async (email: string, code: string) => { codes.set(email, code); }), sendApprovalEmail: vi.fn(async () => undefined), sendRejectionEmail: vi.fn(async () => undefined), verifyTransport: vi.fn() }));
import { prisma } from '../config/database';
import { env } from '../config';
import { createApp } from '../app';
import { sha256, signAccessToken } from '../utils/security';
import { registerApplicant } from '../services/auth.service';
import { legacyMembershipPolicy, SCHOOL_STUDENT_TYPE, STEM_COLLEGE_STUDENT_TYPE, type MembershipPolicy } from '../domain/membership';
import { COMMEMORATIVE_AWARD_LABELS } from '../domain/award-nomination';
import { currentMembershipPolicy, runMembershipJobs, anniversary } from '../services/membership-policy.service';
import { readXlsxEntries } from '../utils/excel-sheet';
import { updateSettings } from '../services/settings.service';
import { setMemberDirectoryLoadGateForTests, setMemberDirectoryRefreshMsForTests } from '../services/platform.service';
import type { Request } from 'express';
const app = createApp(), prefix = 'membership-policy-test-', api = '/api/v1';
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWPQcKvAihiGlgQAZBI5gU442lQAAAAASUVORK5CYII=', 'base64');
let adminId: string, token: string, auditFail = false;
let original: Awaited<ReturnType<typeof prisma.platformSetting.findMany>> | undefined, revisions: Awaited<ReturnType<typeof prisma.settingRevision.findMany>> | undefined;
prisma.$use(async (p, next) => { if (auditFail && p.model === 'AuditLog' && p.action === 'create') throw new Error('Injected membership audit failure'); return next(p); });
async function session(userId: string, role: 'ADMIN' | 'APPLICANT' | 'MEMBER') {
  const s = await prisma.session.create({ data: { userId, tokenHash: sha256(randomUUID()), expiresAt: new Date(Date.now() + 86400000) } });
  return signAccessToken({ sub: userId, role, sessionId: s.id });
}
async function cleanup() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: prefix }, id: { not: adminId ?? '' } }, select: { id: true } });
  const ids = users.map(u => u.id);
  const applications = await prisma.membershipApplication.findMany({ where: { userId: { in: ids } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { entityId: { in: applications.map(a => a.id) } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  const files = await prisma.fileObject.findMany({ where: { originalName: { startsWith: prefix } } });
  await prisma.fileObject.deleteMany({ where: { id: { in: files.map(f => f.id) } } });
  await Promise.all(files.map(f => fs.unlink(path.resolve(env.UPLOAD_STORAGE_PATH, f.storageKey)).catch(() => undefined)));
  await prisma.emailOtp.deleteMany({ where: { email: { startsWith: prefix } } });
}
async function upload(kind: 'pdf' | 'png' = 'pdf') {
  const file = kind === 'png' ? png : pdf;
  const filename = `${prefix}${randomUUID()}.${kind === 'png' ? 'png' : 'pdf'}`;
  const contentType = kind === 'png' ? 'image/png' : 'application/pdf';
  const r = await request(app).post(api + '/files/registration').attach('file', file, { filename, contentType });
  expect(r.status).toBe(201); return { fileId: r.body.data.id as string, claimToken: r.body.data.claimToken as string };
}
function input(documents: { kind: 'CV' | 'CREDENTIAL' | 'PHOTO'; fileId: string; claimToken: string }[] = [], professionalType = 'Researcher') {
  return { fullName: 'Policy Applicant', firstName: 'Policy', lastName: 'Applicant', email: `${prefix}${randomUUID()}@example.test`, professionalType, institution: 'Test Institute', credentials: 'Professional research credentials', education: 'Doctoral degree in research', researchInterests: [COMMEMORATIVE_AWARD_LABELS[0]], documents, agreeTerms: true as const };
}
async function policy(values: Partial<MembershipPolicy>) {
  const current = await currentMembershipPolicy();
  await updateSettings(adminId, 'membership', current.revision, values);
  return currentMembershipPolicy();
}
async function applicant(values: Partial<MembershipPolicy> = {}, legacy = false, professionalType = 'Researcher') {
  // Keep fees off in the fixture unless a test opts in, so approval-path tests stay focused.
  const snap = { revision: 1, values: { ...legacyMembershipPolicy, requireProfile: false, requireCredential: false, applicationFeeEnabled: false, paymentInstructions: '', ...values } };
  const documents = [{ kind: 'PHOTO' as const, ...await upload('png') }, ...(legacy ? [{ kind: 'CV' as const, ...await upload() }, { kind: 'CREDENTIAL' as const, ...await upload() }] : [])];
  const payload = input(documents, professionalType);
  const registered = await registerApplicant({ ...payload, ...(snap.values.applicationFeeEnabled && professionalType !== 'Student' ? { paymentReference: 'UPI1234567890', paymentScreenshot: await upload('png') } : {}), ...(!legacy ? { membershipPolicy: snap } : {}) }, { get: () => undefined } as unknown as Request);
  const application = await prisma.membershipApplication.findUniqueOrThrow({ where: { userId: registered.user.id } });
  return { ...application, token: await session(registered.user.id, 'APPLICANT') };
}
const post = (id: string, suffix: string, body: unknown = {}, t = token) => request(app).post(`${api}/admin/membership/${id}/${suffix}`).set('Authorization', `Bearer ${t}`).send(body);
const approve = (id: string, memberId?: string) => request(app).post(`${api}/admin/members/${id}/approve`).set('Authorization', `Bearer ${token}`).send({ memberId });
const detail = (id: string) => request(app).get(`${api}/admin/membership/${id}`).set('Authorization', `Bearer ${token}`);
function isolatedTestDatabase(): boolean {
  try {
    const url = new URL(env.DATABASE_URL);
    return ['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname.endsWith('_test');
  } catch {
    return false;
  }
}
beforeAll(async () => {
  if (!isolatedTestDatabase()) throw Error('Use isolated test MySQL');
  original = await prisma.platformSetting.findMany(); revisions = await prisma.settingRevision.findMany();
  const admin = await prisma.user.create({ data: { fullName: 'Membership Policy Admin', email: `${prefix}admin@example.test`, role: 'ADMIN', status: 'ACTIVE' } }); adminId = admin.id; token = await session(adminId, 'ADMIN');
});
beforeEach(async () => {
  if (!isolatedTestDatabase()) return;
  auditFail = false; await prisma.platformSetting.deleteMany({ where: { section: 'membership' } }); await prisma.settingRevision.deleteMany({ where: { section: 'membership' } });
});
afterEach(async () => { auditFail = false; setMemberDirectoryLoadGateForTests(undefined); setMemberDirectoryRefreshMsForTests(undefined); if (isolatedTestDatabase()) await cleanup(); });
afterAll(async () => {
  if (!isolatedTestDatabase() || !original || !revisions) { await prisma.$disconnect(); return; }
  await prisma.platformSetting.deleteMany(); await prisma.settingRevision.deleteMany();
  if (original.length) await prisma.platformSetting.createMany({ data: original }); if (revisions.length) await prisma.settingRevision.createMany({ data: revisions });
  await prisma.auditLog.deleteMany({ where: { actorId: adminId } }); await prisma.user.delete({ where: { id: adminId } }); await prisma.$disconnect();
});
describe('Membership settings, registration and review', () => {
  it('persists every new setting and exposes only applicant policy fields', async () => {
    const values = { ...legacyMembershipPolicy, idIssuance: 'MANUAL' as const, idPrefix: 'FORUM', idPadding: 8, requireProfile: false, requireCredential: false, applicationFeeEnabled: true, applicationFee: '125.50', annualDuesEnabled: true, annualDues: '500.00', currency: 'USD' as const, paymentInstructions: 'Pay externally using your application code.', waiversEnabled: true, referralCount: 2, referenceLetterCount: 2, autoArchive: true, archiveAfterDays: 45 };
    await policy(values); expect((await currentMembershipPolicy()).values).toEqual(values);
    const publicResponse = await request(app).get(api + '/public/membership-policy'); expect(publicResponse.status).toBe(200); expect(publicResponse.body.data.applicationFee).toBe('125.50'); expect(publicResponse.body.data.idPrefix).toBeUndefined();
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { actorId: adminId, action: 'PlatformSettingsUpdated' }, orderBy: { createdAt: 'desc' } });
    expect(audit.metadata).toHaveProperty('changedFields'); expect(JSON.stringify(audit)).not.toContain(values.paymentInstructions);
  });
  it('publishes the UPI payment link only while a valid UPI ID is set, and audits who changed it', async () => {
    const initial = await request(app).get(api + '/public/membership-policy');
    expect(initial.body.data.upiPayment).toBeNull();
    await policy({ requireProfile: false, requireCredential: false, upiId: 'ifsmhp.fees@hdfcbank', upiPayeeName: 'IFSMHP Forum' });
    const shown = await request(app).get(api + '/public/membership-policy');
    expect(shown.body.data.upiPayment).toEqual({ upiId: 'ifsmhp.fees@hdfcbank', payeeName: 'IFSMHP Forum', amount: '100.00', uri: 'upi://pay?pa=ifsmhp.fees@hdfcbank&pn=IFSMHP%20Forum&am=100.00&cu=INR' });
    expect(shown.body.data.upiId).toBeUndefined();
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { actorId: adminId, action: 'PlatformSettingsUpdated' }, orderBy: { createdAt: 'desc' } });
    expect(audit.changes).toMatchObject({ upiId: { before: '', after: 'ifsmhp.fees@hdfcbank' }, upiPayeeName: { before: 'IFSMHP', after: 'IFSMHP Forum' } });
    const destination = await prisma.auditLog.findMany({ where: { actorId: adminId, action: 'PaymentDestinationChanged' } });
    expect(destination).toHaveLength(1);
    expect(destination[0]).toMatchObject({ severity: 'WARNING', module: 'SETTINGS', changes: { upiId: { before: '', after: 'ifsmhp.fees@hdfcbank' }, upiPayeeName: { before: 'IFSMHP', after: 'IFSMHP Forum' } } });
    await policy({ applicationFee: '250.50' });
    expect((await request(app).get(api + '/public/membership-policy')).body.data.upiPayment.uri).toContain('&am=250.50&cu=INR');
    expect(await prisma.auditLog.count({ where: { actorId: adminId, action: 'PaymentDestinationChanged' } })).toBe(1);
    const registered = await registerApplicant({ ...input([{ kind: 'PHOTO', ...await upload('png') }], 'Psychologist'), membershipPolicy: await currentMembershipPolicy(), paymentReference: 'UPI1234567890', paymentScreenshot: await upload('png') }, { get: () => undefined } as unknown as Request);
    const stored = await prisma.membershipApplication.findUniqueOrThrow({ where: { userId: registered.user.id } });
    expect(stored.policySnapshot).toMatchObject({ applicationFee: '250.50' });
    expect(stored.policySnapshot).not.toHaveProperty('upiId');
    expect(stored.policySnapshot).not.toHaveProperty('upiPayeeName');
    expect((await detail(stored.id)).body.data.charges[0]).toMatchObject({ kind: 'APPLICATION', amount: '250.50', status: 'UNPAID' });
    await policy({ currency: 'USD' });
    expect((await request(app).get(api + '/public/membership-policy')).body.data.upiPayment).toBeNull();
    await policy({ currency: 'INR', upiId: '' });
    expect((await request(app).get(api + '/public/membership-policy')).body.data.upiPayment).toBeNull();
  });
  it('lets only an administrator change the UPI ID', async () => {
    const a = await applicant();
    const body = { expectedRevision: 0, values: { upiId: 'attacker@examplebank' } };
    expect((await request(app).patch(api + '/admin/settings/membership').send(body)).status).toBe(401);
    expect((await request(app).patch(api + '/admin/settings/membership').set('Authorization', `Bearer ${a.token}`).send(body)).status).toBe(403);
    expect((await currentMembershipPolicy()).values.upiId).toBe('');
    expect((await request(app).get(api + '/public/membership-policy')).body.data.upiPayment).toBeNull();
  });
  it.each([{ upiId: 'not a upi id' }, { upiId: 'ifsmhp@hdfcbank&am=1' }, { upiId: 'ifsmhp@hdfcbank&pa=attacker@examplebank' }, { upiId: 'upi://pay?pa=attacker@examplebank' }, { upiId: 42 }, { upiPayeeName: 'IFSMHP&am=1' }, { upiId: 'ifsmhp@hdfcbank', upiPayeeName: '' },
    { idPrefix: 'bad prefix' }, { idPadding: 3 }, { idPadding: 11 }, { applicationFee: '-1' }, { applicationFee: '1.999' }, { annualDues: 10 }, { currency: 'XXX' }, { referralCount: 6 }, { referralCount: -1 }, { referenceLetterCount: 6 }, { archiveAfterDays: 0 }, { archiveAfterDays: 3651 }, { applicationFeeEnabled: true, applicationFee: '0.00' }, { applicationFeeEnabled: true, applicationFee: '20', paymentInstructions: '' }])('rejects malformed settings %j', async values => {
    const response = await request(app).patch(api + '/admin/settings/membership').set('Authorization', `Bearer ${token}`).send({ expectedRevision: 0, values }); expect(response.status).toBe(422); expect((await currentMembershipPolicy()).revision).toBe(0);
  });
  it('snapshots policy through upload, OTP resend, verification, review and approval', async () => {
    const snap = await policy({ applicationFeeEnabled: true, applicationFee: '100.00', paymentInstructions: 'Bank transfer with application code', waiversEnabled: true, referralCount: 1, referenceLetterCount: 1, annualDuesEnabled: true, annualDues: '500.00' });
    const documents = [{ kind: 'PHOTO' as const, ...await upload('png') }, { kind: 'CV' as const, ...await upload() }, { kind: 'CREDENTIAL' as const, ...await upload() }], letter = await upload();
    const proof = await upload('png');
    const payload = { ...input(documents), purpose: 'REGISTER', policyRevision: snap.revision, referrals: [{ name: 'Referrer Name', email: 'referrer@example.test', organization: 'University' }], referenceLetters: [letter], waiverReason: 'Please consider my financial hardship.', paymentReference: 'UPI1234567890', paymentScreenshot: proof };
    expect((await request(app).post(api + '/auth/otp/request').send(payload)).status).toBe(200);
    await policy({ requireProfile: false, referralCount: 5, applicationFee: '900.00' });
    await prisma.emailOtp.updateMany({ where: { email: payload.email }, data: { lastSentAt: new Date(0) } });
    expect((await request(app).post(api + '/auth/otp/resend').send({ purpose: 'REGISTER', email: payload.email })).status).toBe(200);
    const verified = await request(app).post(api + '/auth/otp/verify').send({ purpose: 'REGISTER', email: payload.email, code: codes.get(payload.email) }); expect(verified.status).toBe(201);
    const own = await request(app).get(api + '/membership').set('Authorization', `Bearer ${verified.body.data.accessToken}`); expect(own.status).toBe(200); expect(own.body.data.charges[0]).toMatchObject({ amount: '100.00', claimedReference: 'UPI1234567890', claimedScreenshot: { fileId: proof.fileId } }); expect(own.body.data.referrals).toBeUndefined();
    const id = own.body.data.applicationId; expect((await approve(id)).status).toBe(422);
    expect((await post(id, 'evidence-review')).status).toBe(200);
    const charge = own.body.data.charges[0]; expect((await post(id, `charges/${charge.id}/waiver-decision`, { recordId: charge.waivers[0].id, status: 'APPROVED', reason: 'Hardship evidence reviewed and accepted.' })).status).toBe(200);
    expect((await approve(id)).status).toBe(200);
    const saved = await prisma.membershipApplication.findUniqueOrThrow({ where: { id }, include: { referenceLetters: true, referrals: true, profile: true } }); expect(saved.policyRevision).toBe(snap.revision); expect(saved.referrals).toHaveLength(1); expect(saved.referenceLetters).toHaveLength(1); expect(saved.profile.memberId).toMatch(/^IFSMHP-\d{6}$/);
    expect((await detail(id)).body.data.charges.find((c: { kind: string }) => c.kind === 'ANNUAL').amount).toBe('500.00');
    const memberView = await request(app).get(api + '/members/me/profile').set('Authorization', `Bearer ${verified.body.data.accessToken}`); expect(memberView.status).toBe(200);
    const auditRows = await prisma.auditLog.findMany({ where: { entityId: id } }); expect(JSON.stringify(auditRows)).not.toContain(payload.waiverReason); expect(JSON.stringify(auditRows)).not.toContain('referrer@example.test');
  });
  it('rejects the retired Others professional type and blocks approval of that category', async () => {
    const snap = await policy({ requireProfile: false, requireCredential: false });
    const photo = { kind: 'PHOTO' as const, ...await upload('png') };
    const others = await request(app).post(api + '/auth/otp/request').send({ ...input([photo], 'Others'), purpose: 'REGISTER', policyRevision: snap.revision });
    expect(others.status).toBe(422);
    expect(JSON.stringify(others.body)).toContain('Others');
    const pending = await applicant({ requireProfile: false, requireCredential: false });
    await prisma.memberProfile.update({ where: { id: pending.profileId }, data: { professionalType: 'Others' } });
    const view = await detail(pending.id);
    expect(view.body.data.approvalProblems).toContain('The professional type Others is no longer accepted, so this application cannot be approved.');
    expect((await approve(pending.id)).status).toBe(422);
    expect((await request(app).post(`${api}/admin/members/${pending.id}/reject`).set('Authorization', `Bearer ${token}`).send({ reason: 'The selected category was no more valid hence rejecting the application' })).status).toBe(200);
  });
  it('requires a policy refresh when the submitted form revision is stale', async () => {
    await policy({ requireProfile: false, requireCredential: false });
    const r = await request(app).post(api + '/auth/otp/request').send({ ...input(), purpose: 'REGISTER', policyRevision: 0 }); expect(r.status).toBe(409);
    expect(await prisma.emailOtp.count({ where: { email: { startsWith: prefix } } })).toBe(0);
  });
  it('accepts optional documents but still rejects invalid supplied claims', async () => {
    const snap = await policy({ requireProfile: false, requireCredential: false });
    const good = { ...input([{ kind: 'PHOTO', ...await upload('png') }]), paymentReference: 'UPI1234567890', paymentScreenshot: await upload('png') };
    expect((await request(app).post(api + '/auth/otp/request').send({ ...good, purpose: 'REGISTER', policyRevision: snap.revision })).status).toBe(200);
    expect((await request(app).post(api + '/auth/otp/request').send({ ...input([{ kind: 'CV', fileId: 'missing', claimToken: 'x'.repeat(30) }]), purpose: 'REGISTER' })).status).toBe(422);
    expect((await request(app).post(api + '/auth/otp/request').send({ ...input([{ kind: 'PHOTO', ...await upload('png') }]), purpose: 'REGISTER', professionalType: 'Student', policyRevision: snap.revision })).status).toBe(201);
    expect((await request(app).post(api + '/auth/otp/request').send({ ...input(), purpose: 'REGISTER', policyRevision: snap.revision })).status).toBe(422);
  });
  it('creates a Student application without an email code and still codes every other category', async () => {
    const snap = await policy({ requireProfile: false, requireCredential: false, applicationFeeEnabled: false });
    const student = { ...input([{ kind: 'PHOTO', ...await upload('png') }], 'Student'), purpose: 'REGISTER' as const, policyRevision: snap.revision };
    const created = await request(app).post(api + '/auth/otp/request').send(student);
    expect(created.status).toBe(201);
    expect(created.body.data.verificationRequired).toBe(false);
    expect(created.body.data.user.role).toBe('APPLICANT');
    expect(created.body.data.accessToken).toEqual(expect.any(String));
    expect(created.headers['set-cookie']?.join(';')).toContain('refreshToken');
    expect(await prisma.user.count({ where: { email: student.email } })).toBe(1);
    expect(await prisma.emailOtp.count({ where: { email: student.email } })).toBe(0);
    expect(codes.has(student.email)).toBe(false);
    expect((await request(app).post(api + '/auth/otp/request').send(student)).status).toBe(409);
    const missingPhoto = { ...input([], 'Student'), purpose: 'REGISTER' as const, policyRevision: snap.revision };
    const withoutPhoto = await request(app).post(api + '/auth/otp/request').send(missingPhoto);
    expect(withoutPhoto.status).toBe(201);
    expect(await prisma.user.count({ where: { email: missingPhoto.email } })).toBe(1);
    const imported = await prisma.user.findUniqueOrThrow({ where: { email: missingPhoto.email }, include: { memberProfile: { include: { credentials: true } } } });
    expect(imported.memberProfile?.credentials).toEqual([]);
    expect(imported.memberProfile?.avatarFileId).toBeNull();
    const login = await request(app).post(api + '/auth/otp/request').send({ purpose: 'LOGIN', email: student.email });
    expect(login.status).toBe(200);
    expect(login.body.data.verificationRequired).toBeUndefined();
    expect(codes.has(student.email)).toBe(true);
    for (const professionalType of [SCHOOL_STUDENT_TYPE, STEM_COLLEGE_STUDENT_TYPE, 'Psychologist']) {
      const body = { ...input([{ kind: 'PHOTO', ...await upload('png') }], professionalType), purpose: 'REGISTER' as const, policyRevision: snap.revision };
      const coded = await request(app).post(api + '/auth/otp/request').send(body);
      expect(coded.status).toBe(200);
      expect(coded.body.data.verificationRequired).toBe(true);
      expect(coded.body.data.accessToken).toBeUndefined();
      expect(await prisma.emailOtp.count({ where: { email: body.email } })).toBe(1);
      expect(await prisma.user.count({ where: { email: body.email } })).toBe(0);
      expect(codes.has(body.email)).toBe(true);
    }
  });
  it('rejects missing and duplicate referrals, missing letters, and forged policy snapshots', async () => {
    await policy({ requireProfile: false, requireCredential: false, referralCount: 2, referenceLetterCount: 1 });
    for (const extra of [{}, { referrals: [{ name: 'Person One', email: 'a@example.test' }, { name: 'Person Two', email: 'a@example.test' }] }, { referrals: [{ name: 'Person One', email: 'a@example.test' }, { name: 'Person Two', email: 'b@example.test' }] }, { membershipPolicy: { values: legacyMembershipPolicy, revision: 0 } }]) {
      expect((await request(app).post(api + '/auth/otp/request').send({ ...input(), purpose: 'REGISTER', ...extra })).status).toBe(422);
    }
  });
  it('keeps historical applications and OTP drafts under legacy rules', async () => {
    const old = await applicant({}, true);
    await policy({ idIssuance: 'MANUAL', applicationFeeEnabled: true, applicationFee: '50', paymentInstructions: 'External payment', referralCount: 5 });
    expect((await approve(old.id)).status).toBe(200);
    const documents = [{ kind: 'PHOTO' as const, ...await upload('png') }, { kind: 'CV' as const, ...await upload() }, { kind: 'CREDENTIAL' as const, ...await upload() }];
    const draft = input(documents), code = '123456';
    await prisma.emailOtp.create({ data: { email: draft.email, purpose: 'REGISTER', payload: draft, codeHash: sha256(`REGISTER:${draft.email}:${code}`), expiresAt: new Date(Date.now() + 60000), lastSentAt: new Date() } });
    const verified = await request(app).post(api + '/auth/otp/verify').send({ email: draft.email, purpose: 'REGISTER', code });
    expect(verified.status).toBe(201);
    const a = await prisma.membershipApplication.findUniqueOrThrow({ where: { userId: verified.body.data.user.id } }); expect(a.policySnapshot).toBeNull(); expect((await approve(a.id)).status).toBe(200);
  });
  it('requires manual IDs and rejects duplicates without changing mappings', async () => {
    const a = await applicant({ idIssuance: 'MANUAL' }), b = await applicant({ idIssuance: 'MANUAL' });
    expect((await approve(a.id)).status).toBe(422); expect((await approve(a.id, 'MEMBER-CUSTOM-001')).status).toBe(200);
    expect((await approve(b.id, 'member-custom-001')).status).toBe(409);
    expect((await prisma.membershipApplication.findUniqueOrThrow({ where: { id: b.id } })).status).toBe('PENDING');
  });
  it('allocates different automatic IDs during simultaneous approvals', async () => {
    const a = await applicant({ idPrefix: 'TEST', idPadding: 8 }), b = await applicant({ idPrefix: 'TEST', idPadding: 8 });
    const responses = await Promise.all([approve(a.id), approve(b.id)]); expect(responses.map(r => r.status)).toEqual([200, 200]);
    const ids = responses.map(r => r.body.data.memberId); expect(new Set(ids).size).toBe(2); expect(ids[0]).toMatch(/^TEST-\d{8}$/);
    expect((await request(app).post(`${api}/admin/members/${a.id}/reject`).set('Authorization', `Bearer ${token}`).send({ reason: 'No longer valid rejection' })).status).toBe(409);
  });
});
describe('Charges, waivers, archive jobs and authorization', () => {
  it('approves a rejected unpaid application and leaves the fee unpaid', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '100.00', paymentInstructions: 'Pay INR 100 to IFSMHP' });
    expect((await approve(a.id)).status).toBe(422);
    await prisma.user.update({ where: { id: a.userId }, data: { status: 'REJECTED' } });
    await prisma.membershipApplication.update({ where: { id: a.id }, data: { status: 'REJECTED', rejectionReason: 'The bank declined the payment.' } });
    expect((await approve(a.id)).status).toBe(422);
    const waived = await request(app).post(`${api}/admin/members/${a.id}/approve`).set('Authorization', `Bearer ${token}`).send({ approveWithoutPayment: true, reviewNotes: 'Approved without the registration fee.' });
    expect(waived.status).toBe(200);
    const charge = await prisma.membershipCharge.findFirstOrThrow({ where: { applicationId: a.id, kind: 'APPLICATION' }, include: { payments: true, waivers: true } });
    expect(charge.payments).toHaveLength(0);
    expect(charge.waivers.filter((waiver) => waiver.status === 'APPROVED')).toHaveLength(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.userId } })).status).toBe('ACTIVE');
  });
  it('blocks Others until the administrator confirms that category', async () => {
    const a = await applicant({ applicationFeeEnabled: false });
    await prisma.memberProfile.update({ where: { id: a.profileId }, data: { professionalType: 'Others' } });
    expect((await approve(a.id)).status).toBe(422);
    const approved = await request(app).post(`${api}/admin/members/${a.id}/approve`).set('Authorization', `Bearer ${token}`).send({ approveRetiredType: true });
    expect(approved.status).toBe(200);
    expect((await prisma.memberProfile.findUniqueOrThrow({ where: { id: a.profileId } })).professionalType).toBe('Others');
  });
  it('skips the application fee for Student applicants and allows approval without payment', async () => {
    const student = await applicant({ applicationFeeEnabled: true, applicationFee: '100.00', paymentInstructions: 'Pay INR 100 to IFSMHP' }, false, 'Student');
    const charged = await applicant({ applicationFeeEnabled: true, applicationFee: '100.00', paymentInstructions: 'Pay INR 100 to IFSMHP' }, false, 'Psychologist');
    const studentDetail = await detail(student.id); const chargedDetail = await detail(charged.id);
    expect(studentDetail.body.data.applicationFeeExempt).toBe(true);
    expect(studentDetail.body.data.charges.filter((c: { kind: string }) => c.kind === 'APPLICATION')).toEqual([]);
    expect(chargedDetail.body.data.applicationFeeExempt).toBe(false);
    expect(chargedDetail.body.data.charges[0]).toMatchObject({ kind: 'APPLICATION', amount: '100.00', status: 'UNPAID' });
    expect((await approve(student.id)).status).toBe(200);
    expect((await approve(charged.id)).status).toBe(422);
  });
  it('lets applicants claim a UTR without settling, then admin records payment before approval', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '100.00', paymentInstructions: 'Pay INR 100 to IFSMHP' });
    const c = (await detail(a.id)).body.data.charges[0];
    const proof = await upload('png');
    expect((await request(app).post(`${api}/membership/charges/${c.id}/payment-claims`).set('Authorization', `Bearer ${a.token}`).send({ requestId: randomUUID(), reference: 'UPI1234567890' })).status).toBe(422);
    expect((await request(app).post(`${api}/membership/charges/${c.id}/payment-claims`).set('Authorization', `Bearer ${a.token}`).send({ requestId: randomUUID(), reference: 'UPI1234567890', ...(await upload()) })).status).toBe(422);
    const claimBody = { requestId: randomUUID(), reference: 'UPI1234567890', ...proof };
    const claimed = await request(app).post(`${api}/membership/charges/${c.id}/payment-claims`).set('Authorization', `Bearer ${a.token}`).send(claimBody);
    expect(claimed.status).toBe(200);
    expect(claimed.body.data.charges[0]).toMatchObject({ status: 'UNPAID', claimedReference: 'UPI1234567890', claimedScreenshot: { fileId: proof.fileId } });
    expect((await request(app).post(`${api}/membership/charges/${c.id}/payment-claims`).set('Authorization', `Bearer ${a.token}`).send(claimBody)).status).toBe(200);
    expect((await approve(a.id)).status).toBe(422);
    expect((await post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'DIFFERENT-UTR-99' })).status).toBe(422);
    expect((await post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'UPI 1234567890' })).status).toBe(200);
    expect((await detail(a.id)).body.data.charges[0].status).toBe('PAID');
    expect((await approve(a.id)).status).toBe(200);
  });
  it('records payment once, preserves full history, and gates approval after correction', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '125.50', paymentInstructions: 'Bank transfer' });
    const c = (await detail(a.id)).body.data.charges[0]; const body = { requestId: randomUUID(), reference: 'UPI1234567890' };
    expect((await approve(a.id)).status).toBe(422);
    const saved = await post(a.id, `charges/${c.id}/payments`, body); expect(saved.status).toBe(200); expect((await post(a.id, `charges/${c.id}/payments`, body)).status).toBe(200);
    expect(await prisma.membershipPayment.count({ where: { chargeId: c.id } })).toBe(1);
    expect((await post(a.id, `charges/${c.id}/corrections`, { recordId: saved.body.data.charges[0].payments[0].id, reason: 'Incorrect payment reference verified.' })).status).toBe(200);
    expect((await approve(a.id)).status).toBe(422);
    expect((await post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'upi 1234567890' })).status).toBe(200); expect((await approve(a.id)).status).toBe(200);
  });
  it('serializes duplicate payments and approval racing with settlement', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '10' }); const c = (await detail(a.id)).body.data.charges[0];
    const responses = await Promise.all([post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'UPI1234567890' }), post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'UPI1234567890' }), approve(a.id)]);
    expect(responses.slice(0, 2).map(r => r.status).sort()).toEqual([200, 409]); expect([200, 422]).toContain(responses[2]!.status);
    expect(await prisma.membershipPayment.count({ where: { chargeId: c.id } })).toBe(1);
  });
  it('allows own waiver requests and admin decisions, but prevents cross-account access', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '10', waiversEnabled: true }), other = await applicant(); const c = (await detail(a.id)).body.data.charges[0];
    const endpoint = `${api}/membership/charges/${c.id}/waivers`, body = { requestId: randomUUID(), reason: 'Unable to pay due to hardship.' };
    expect((await request(app).post(endpoint).set('Authorization', `Bearer ${other.token}`).send(body)).status).toBe(404);
    const r = await request(app).post(endpoint).set('Authorization', `Bearer ${a.token}`).send(body); expect(r.status).toBe(200);
    expect((await request(app).post(endpoint).set('Authorization', `Bearer ${a.token}`).send(body)).status).toBe(200);
    const waiver = r.body.data.charges[0].waivers[0]; expect((await post(a.id, `charges/${c.id}/waiver-decision`, { recordId: waiver.id, status: 'APPROVED', reason: 'Approved after reviewing the application.' }, a.token)).status).toBe(403);
    expect((await post(a.id, `charges/${c.id}/waiver-decision`, { recordId: waiver.id, status: 'APPROVED', reason: 'Approved after reviewing the application.' })).status).toBe(200);
    expect((await post(a.id, `charges/${c.id}/waiver-decision`, { recordId: waiver.id, status: 'REVOKED', reason: 'Correcting a mistaken waiver decision.' })).status).toBe(200);
    expect((await approve(a.id)).status).toBe(422);
  });
  it('rolls back membership changes if auditing fails', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '10' }); const c = (await detail(a.id)).body.data.charges[0]; auditFail = true;
    expect((await post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'UPI1234567890' })).status).toBe(500); auditFail = false;
    expect(await prisma.membershipPayment.count({ where: { chargeId: c.id } })).toBe(0);
  });
  it('creates anniversary dues once, catches up after restart and preserves access', async () => {
    const a = await applicant({ annualDuesEnabled: true, annualDues: '40.00' }); expect((await approve(a.id)).status).toBe(200);
    await prisma.membershipCharge.deleteMany({ where: { applicationId: a.id } });
    await prisma.memberProfile.update({ where: { id: a.profileId }, data: { approvedAt: new Date('2024-02-29T10:00:00Z') } });
    await Promise.all([runMembershipJobs(new Date('2026-03-01T00:00:00Z')), runMembershipJobs(new Date('2026-03-01T00:00:00Z'))]);
    await runMembershipJobs(new Date('2026-03-01T00:00:00Z'));
    const charges = await prisma.membershipCharge.findMany({ where: { applicationId: a.id }, orderBy: { periodYear: 'asc' } }); expect(charges).toHaveLength(3); expect(charges[1]!.dueAt.toISOString()).toBe('2025-03-30T10:00:00.000Z');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.userId } })).status).toBe('ACTIVE');
    expect(anniversary(new Date('2024-02-29T10:00:00Z'), 2025).toISOString()).toBe('2025-02-28T10:00:00.000Z');
  });
  it('archives only enrolled rejections, retains records, and respects restoration', async () => {
    const a = await applicant({ autoArchive: true, archiveAfterDays: 1 }), legacy = await applicant({}, true);
    await prisma.membershipApplication.updateMany({ where: { id: { in: [a.id, legacy.id] } }, data: { status: 'REJECTED', reviewedAt: new Date('2025-01-01') } });
    await runMembershipJobs(new Date('2025-01-03')); expect((await detail(a.id)).body.data.archivedAt).toBeTruthy(); expect((await detail(legacy.id)).body.data.archivedAt).toBeNull();
    const archived = await request(app).get(api + '/admin/members?archive=archived').set('Authorization', `Bearer ${token}`); expect(archived.body.data.items.map((r: { id: string }) => r.id)).toContain(a.id);
    const active = await request(app).get(api + '/admin/members').set('Authorization', `Bearer ${token}`); expect(active.body.data.items.map((r: { id: string }) => r.id)).not.toContain(a.id);
    expect((await post(a.id, 'restore')).status).toBe(200); await runMembershipJobs(new Date('2025-01-04')); expect((await detail(a.id)).body.data.archivedAt).toBeNull();
    expect((await post(a.id, 'restore', { enableAutoArchive: true })).status).toBe(200); await runMembershipJobs(new Date('2025-01-04')); expect((await detail(a.id)).body.data.archivedAt).toBeTruthy();
    expect(await prisma.user.findUnique({ where: { id: a.userId } })).toBeTruthy();
  });
  it('returns a clean empty state for historical members without applications', async () => {
    const user = await prisma.user.create({ data: { fullName: 'Historical member', email: `${prefix}${randomUUID()}@example.test`, role: 'MEMBER', status: 'ACTIVE', memberProfile: { create: { professionalType: 'Researcher', institution: 'Old Institute', memberId: `OLD-${randomUUID()}` } } } });
    const response = await request(app).get(api + '/membership').set('Authorization', `Bearer ${await session(user.id, 'MEMBER')}`);
    expect(response.status).toBe(200); expect(response.body.data.charges).toEqual([]); expect(response.body.data.policy.waiversEnabled).toBe(false);
  });
  it('does not expose private letters to another member', async () => {
    const snap = await policy({ requireProfile: false, requireCredential: false, referenceLetterCount: 1 }), letter = await upload();
    const payload = { ...input([{ kind: 'PHOTO', ...await upload('png') }]), referenceLetters: [letter], membershipPolicy: snap, paymentReference: 'UPI1234567890', paymentScreenshot: await upload('png') };
    const registered = await registerApplicant(payload, { get: () => undefined } as unknown as Request);
    const other = await applicant();
    const ownerToken = await session(registered.user.id, 'APPLICANT');
    expect((await request(app).get(`${api}/files/${letter.fileId}/download`).set('Authorization', `Bearer ${other.token}`)).status).toBe(404);
    expect((await request(app).get(`${api}/files/${letter.fileId}/download`).set('Authorization', `Bearer ${ownerToken}`)).status).toBe(200);
    expect((await request(app).get(`${api}/files/${letter.fileId}/download`).set('Authorization', `Bearer ${token}`)).status).toBe(200);
  });
  it('rejects disabled waivers and unapproved changes to a charge amount', async () => {
    const a = await applicant({ applicationFeeEnabled: true, applicationFee: '10' }); const c = (await detail(a.id)).body.data.charges[0];
    expect((await post(a.id, `charges/${c.id}/waivers`, { requestId: randomUUID(), reason: 'Please grant a fee waiver.' })).status).toBe(422);
    expect((await post(a.id, `charges/${c.id}/payments`, { requestId: randomUUID(), reference: 'partial', amount: '1' })).status).toBe(422);
    expect((await detail(a.id)).body.data.charges[0].amount).toBe('10.00');
  });
  it('concurrent manual approvals cannot assign the same ID twice', async () => {
    const a = await applicant({ idIssuance: 'MANUAL' }), b = await applicant({ idIssuance: 'MANUAL' });
    const responses = await Promise.all([approve(a.id, 'SHARED-MANUAL-001'), approve(b.id, 'SHARED-MANUAL-001')]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.memberProfile.count({ where: { memberId: 'SHARED-MANUAL-001' } })).toBe(1);
  });
  it('automatic issuance skips a manually reserved sequence value', async () => {
    const a = await applicant({ idIssuance: 'MANUAL' }), b = await applicant();
    const next = (await prisma.memberIdSequence.findUnique({ where: { year: 0 } }))?.nextNumber ?? 1;
    const reserved = `IFSMHP-${String(next).padStart(6, '0')}`;
    expect((await approve(a.id, reserved)).status).toBe(200); const response = await approve(b.id); expect(response.status).toBe(200); expect(response.body.data.memberId).not.toBe(reserved);
  });
  it('rolls back approval, ID allocation and annual charge when auditing fails', async () => {
    const a = await applicant({ annualDuesEnabled: true, annualDues: '20' }); auditFail = true;
    expect((await approve(a.id)).status).toBe(500); auditFail = false;
    const stored = await prisma.membershipApplication.findUniqueOrThrow({ where: { id: a.id }, include: { profile: true, user: true, charges: true } });
    expect(stored.status).toBe('PENDING'); expect(stored.profile.memberId).toBeNull(); expect(stored.user.role).toBe('APPLICANT'); expect(stored.charges).toHaveLength(0);
  });
  it('requires real authorized sessions for all membership endpoints', async () => {
    const a = await applicant();
    expect((await request(app).get(api + '/membership')).status).toBe(401);
    expect((await post(a.id, 'evidence-review', {}, a.token)).status).toBe(403);
    expect((await request(app).get(`${api}/admin/membership/${a.id}`).set('X-Test-Role', 'ADMIN')).status).toBe(401);
    await prisma.session.updateMany({ where: { userId: a.userId }, data: { revokedAt: new Date() } });
    expect((await request(app).get(api + '/membership').set('Authorization', `Bearer ${a.token}`)).status).toBe(401);
  });
  it('lists approved members publicly and exports the filtered directory as Excel', async () => {
    const listed = await applicant();
    const listedName = `Listed ${randomUUID()}`;
    await prisma.user.update({ where: { id: listed.userId }, data: { fullName: listedName } });
    await prisma.memberProfile.update({ where: { id: listed.profileId }, data: { phone: '9876543210', communicationAddress: 'Private Road' } });
    const approval = await approve(listed.id);
    expect(approval.status).toBe(200);
    const memberId = approval.body.data.memberId as string;
    const pending = await applicant();
    const pendingName = `Pending ${randomUUID()}`;
    await prisma.user.update({ where: { id: pending.userId }, data: { fullName: pendingName } });

    const found = await request(app).get(`${api}/public/members`).query({ q: listedName });
    expect(found.status).toBe(200);
    expect(found.body.data).toMatchObject({ listed: true, items: [expect.objectContaining({ name: listedName, memberId, designation: 'Researcher' })] });
    const publicBody = JSON.stringify(found.body.data);
    expect(publicBody).not.toContain('9876543210');
    expect(publicBody).not.toContain('Private Road');
    expect(publicBody).not.toContain('@example.test');

    const directory = await request(app).get(`${api}/public/members`).query({ limit: 100 });
    expect(directory.status).toBe(200);
    expect(directory.body.data.refreshIntervalSeconds).toBe(1800);
    expect(Date.parse(directory.body.data.refreshedAt as string)).not.toBeNaN();
    expect(directory.headers['cache-control']).toBe('no-cache');
    expect(directory.body.data.pagination.total).toBeGreaterThanOrEqual(1);
    let listedRow = (directory.body.data.items as Array<{ memberId: string }>).find((item) => item.memberId === memberId);
    for (let page = 2; !listedRow && page <= directory.body.data.pagination.pages; page += 1) {
      const next = await request(app).get(`${api}/public/members`).query({ limit: 100, page });
      expect(next.status).toBe(200);
      listedRow = (next.body.data.items as Array<{ memberId: string }>).find((item) => item.memberId === memberId);
    }
    expect(listedRow).toMatchObject({ name: listedName, memberId, designation: 'Researcher' });
    const directoryBody = JSON.stringify(directory.body.data);
    expect(directoryBody).not.toContain('9876543210');
    expect(directoryBody).not.toContain('Private Road');
    expect(directoryBody).not.toContain(pendingName);
    expect(directoryBody).not.toContain('@example.test');

    expect((await request(app).get(`${api}/public/members`).query({ q: pendingName })).body.data.listed).toBe(false);
    expect((await request(app).get(`${api}/public/members`).query({ q: 'a' })).status).toBe(422);
    expect((await request(app).get(`${api}/admin/members/export`)).status).toBe(401);

    const exported = await request(app).get(`${api}/admin/members/export`).query({ q: listedName }).set('Authorization', `Bearer ${token}`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(exported.headers['content-disposition']).toContain('.xlsx');
    const worksheet = readXlsxEntries(exported.body as Buffer).get('xl/worksheets/sheet1.xml') ?? '';
    expect(worksheet).toContain(listedName);
    expect(worksheet).toContain(memberId);
    expect(worksheet).toContain('9876543210');
    expect(worksheet).not.toContain(pendingName);

    const csv = await request(app).get(`${api}/admin/members/export`).query({ format: 'csv', scope: 'all' }).set('Authorization', `Bearer ${token}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain('.csv');
    expect(csv.text).toContain(listedName);
    expect(csv.text).toContain(memberId);
    expect(csv.text.startsWith('\uFEFFFull name,')).toBe(true);
  });
  it('lists a member on the next request after approval, without waiting for the snapshot interval', async () => {
    setMemberDirectoryRefreshMsForTests(30 * 60 * 1000);
    try {
      const before = await request(app).get(`${api}/public/members`).query({ limit: 100 });
      expect(before.status).toBe(200);
      const listed = await applicant();
      const listedName = `Fresh ${randomUUID()}`;
      await prisma.user.update({ where: { id: listed.userId }, data: { fullName: listedName } });
      const approval = await approve(listed.id);
      expect(approval.status).toBe(200);
      const memberId = approval.body.data.memberId as string;
      const after = await request(app).get(`${api}/public/members`).query({ q: listedName });
      expect(after.status).toBe(200);
      expect(after.headers['cache-control']).toBe('no-cache');
      expect(after.body.data).toMatchObject({ listed: true, items: [expect.objectContaining({ name: listedName, memberId })] });
    } finally {
      setMemberDirectoryRefreshMsForTests(undefined);
    }
  });
  it('does not publish a directory read that started before approval', async () => {
    setMemberDirectoryRefreshMsForTests(30 * 60 * 1000);
    let release: () => void = () => undefined;
    let markStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const wait = new Promise<void>((resolve) => { release = resolve; });
    setMemberDirectoryLoadGateForTests({ started: markStarted, wait });
    try {
      const inflight = request(app).get(`${api}/public/members`).query({ limit: 1 });
      const done = inflight.then((response) => response);
      await started;
      const listed = await applicant();
      const listedName = `Overlap ${randomUUID()}`;
      await prisma.user.update({ where: { id: listed.userId }, data: { fullName: listedName } });
      const approval = await approve(listed.id);
      expect(approval.status).toBe(200);
      release();
      expect((await done).status).toBe(200);
      const memberId = approval.body.data.memberId as string;
      const after = await request(app).get(`${api}/public/members`).query({ q: listedName });
      expect(after.status).toBe(200);
      expect(after.body.data).toMatchObject({ listed: true, items: [expect.objectContaining({ name: listedName, memberId })] });
    } finally {
      release();
      setMemberDirectoryLoadGateForTests(undefined);
      setMemberDirectoryRefreshMsForTests(undefined);
    }
  });
});
