import { promises as fsp } from 'node:fs';
import { currentMembershipPolicy, policyFor, validateMembershipEvidence, createCharge, assertRegistrationPayment, recordRegistrationPayment } from './membership-policy.service';
import { copyStoredImageAsAvatar } from './avatar-storage.service';
import { assertSafePath } from '../utils/fileStorage';
import { isApplicationFeeExempt, isRetiredProfessionalType, isSchoolStudent, policySnapshotValues, skipsRegistrationEmailOtp } from '../domain/membership';
import type { MembershipPolicySnapshot } from '../domain/membership';
import { notifyAdmins } from './admin-notifications.service';
import { newAdminPassword } from '../domain/admin-profile';
import type { Request, Response } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database';
import { ApiError } from '../utils/ApiError';
import {
  addDays,
  addHours,
  hashPassword,
  randomToken,
  refreshCookieOptions,
  sha256,
  signAccessToken,
  verifyPassword,
} from '../utils/security';
import { env } from '../config';
import { writeAudit } from './audit.service';
import * as otpService from './otp.service';
import { normalizeEmail } from './otp.service';
import {
  registrationDocumentTitle,
  registrationDocumentType,
  type RegistrationDocumentClaim,
} from './registration-documents.service';

export interface RegisterInput {
  firstName?: string;
  lastName?: string;
  communicationAddress?: string | null;
  permanentAddress?: string | null;
  fullName: string;
  email: string;
  professionalType: string;
  institution: string;
  credentials: string;
  education?: string;
  researchInterests: string[];
  country?: string;
  phone?: string;
  orcid?: string | null;
  /** Replaces the default application-history note. Used by admin imports. */
  submissionNote?: string;
  documents: RegistrationDocumentClaim[];
  policyRevision?: number;
  membershipPolicy?: MembershipPolicySnapshot;
  referrals?: { name: string; email: string; organization: string }[];
  referenceLetters?: { fileId: string; claimToken: string }[];
  waiverReason?: string;
  paymentReference?: string;
  paymentScreenshot?: { fileId: string; claimToken: string };
}

export interface LoginInput {
  email: string;
  password: string;
  remember?: boolean;
}

/** Statuses that may never start a session, whatever the credential. */
const BLOCKED_STATUSES = ['REJECTED', 'SUSPENDED', 'DEACTIVATED'];

/**
 * Where a soft-deleted account's address is parked so a new signup can reclaim
 * the real one. `.invalid` is reserved by RFC 2606 and can never be delivered to.
 */
const DELETED_EMAIL_DOMAIN = 'deleted.invalid';

/**
 * The single "no such account" response.
 *
 * Deliberately one factory rather than a message repeated at each call site:
 * the request and verify paths used to word this differently, so a client that
 * matched on the text rendered the second step as something else entirely.
 */
const noSuchAccount = () =>
  new ApiError(404, 'No account found with this email. Register to join IFSMHP.', [
    { field: 'email', message: 'This email is not registered.' },
  ]);

/**
 * Finds a live account by address.
 *
 * Soft-deleted rows read as absent. `requireAuth` already refuses them, so
 * without this the login paths would hand out a code and a session for an
 * account that 401s on its very next request.
 */
async function findLiveUser(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  return user?.deletedAt ? null : user;
}

/** As `findLiveUser`, with the relations `publicUser` needs to build a session. */
async function findLiveUserForSession(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { memberProfile: true, membershipApplication: true },
  });
  return user?.deletedAt ? null : user;
}

function jsonPayload(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function publicUser(user: {
  firstName?: string | null;
  lastName?: string | null;
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  memberProfile?: { memberId: string | null; professionalType?: string } | null;
  membershipApplication?: { status: string } | null;
}) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    role: user.role,
    status: user.status,
    memberId: user.memberProfile?.memberId ?? null,
    professionalType: user.memberProfile?.professionalType ?? null,
    /**
     * The stored application state, so the client can say "under review" only
     * when that is actually true rather than inferring it from the role.
     * Null for users who never applied (administrators).
     */
    applicationStatus: user.membershipApplication?.status ?? null,
  };
}

/**
 * Creates a refresh session and access token for an already-authenticated user.
 *
 * Shared by password login and OTP login so both paths get identical session
 * semantics — rotation, cookie flags and `lastLoginAt` all live in one place.
 */
async function issueSession(
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    status: string;
    memberProfile?: { memberId: string | null } | null;
    membershipApplication?: { status: string } | null;
  },
  req: Request,
  res: Response,
  remember = false,
  expectedPasswordHash?: string,
  channel?: 'OTP' | 'PASSWORD' | 'REGISTRATION',
) {
  const refreshToken = randomToken(48);
  const expiresAt = addDays(new Date(), remember ? 30 : env.REFRESH_TOKEN_TTL_DAYS);
  const session = await prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`;
  const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
  if (current.deletedAt || (current.role !== 'APPLICANT' && current.status !== 'ACTIVE') || (expectedPasswordHash && current.passwordHash !== expectedPasswordHash)) throw new ApiError(401, 'Credentials changed. Sign in again.');
  const session = await tx.session.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    },
  });
  await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await writeAudit({ actorId: user.id, action: 'LoginSucceeded', entity: `User ${user.id}`, metadata: { channel: channel ?? (req.path.includes('otp') ? 'OTP' : 'PASSWORD') } }, tx);
  return session;
  });

  res.cookie('refreshToken', refreshToken, { ...refreshCookieOptions(), expires: expiresAt });
  return {
    user: publicUser(user),
    accessToken: signAccessToken({ sub: user.id, sessionId: session.id, role: user.role }),
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  };
}

export async function registerApplicant(input: RegisterInput, req: Request) {
  if (isRetiredProfessionalType(input.professionalType)) {
    throw ApiError.unprocessable('The professional type Others is no longer accepted.', [{ field: 'professionalType', message: 'Select a professional type from the list.' }]);
  }
  const email = normalizeEmail(input.email);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing && !existing.deletedAt) {
    throw new ApiError(409, 'An account with this email already exists', [
      { field: 'email', message: 'Use a different email or sign in.' },
    ]);
  }

  const code = `IFSMHP-APP-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;
  const interests = [...new Set(input.researchInterests.map((item) => item.trim()).filter(Boolean))];

  let avatarKey: string | undefined;
  let result: { user: Awaited<ReturnType<typeof prisma.user.create>>; application: { id: string; applicationCode: string; status: string } };
  try {
  result = await prisma.$transaction(async (tx) => {
    // `email` is UNIQUE, so a soft-deleted row still occupies the address even
    // though every auth path treats it as gone. Park it on a tombstone address
    // instead of deleting it — the row still anchors that person's projects,
    // messages and audit trail through real foreign keys.
    if (existing?.deletedAt) {
      await tx.user.update({
        where: { id: existing.id },
        data: { email: `deleted+${existing.id}@${DELETED_EMAIL_DOMAIN}` },
      });
    }

    const policy = policyFor(input.membershipPolicy?.values);
    const school = isSchoolStudent(input.professionalType);
    const institution = school && input.institution.trim().length < 2 ? 'School' : input.institution.trim();
    const credentials = school && input.credentials.trim().length < 10 ? 'School student.' : input.credentials;
    const education = input.education?.trim() ?? '';
    const { documents, letters, referrals } = await validateMembershipEvidence(input, policy, tx);
    if (input.membershipPolicy) await assertRegistrationPayment(input, policy, tx);
    const user = await tx.user.create({
      data: {
        email,
        // Members authenticate by emailed OTP; no password is ever set.
        passwordHash: null,
        fullName: input.fullName.trim(),
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
        role: 'APPLICANT',
        status: 'PENDING',
      },
    });
    const profile = await tx.memberProfile.create({
      data: {
        userId: user.id,
        professionalTitle: input.professionalType,
        professionalType: input.professionalType,
        institution,
        country: input.country ?? null,
        phone: input.phone ?? null,
        biography: credentials.trim() ? credentials : null,
        communicationAddress: input.communicationAddress ?? null,
        permanentAddress: input.permanentAddress?.trim() || null,
        orcid: input.orcid?.trim() || null,
        interests: {
          create: interests.map((name) => ({ name })),
        },
        ...(education.trim()
          ? { education: { create: [{ degree: education.slice(0, 180), institution, detail: education }] } }
          : {}),
      },
    });
    const application = await tx.membershipApplication.create({
      data: {
        applicationCode: code,
        ...(input.membershipPolicy ? { policySnapshot: policySnapshotValues(policy) as unknown as Prisma.InputJsonValue, policyRevision: input.membershipPolicy.revision } : {}),
        referrals: { create: referrals },
        referenceLetters: { create: letters.map(l => ({ fileId: l.fileId })) },
        userId: user.id,
        profileId: profile.id,
        credentialsText: credentials,
        educationText: education,
        researchText: interests.join('\n'),
        histories: { create: { toStatus: 'PENDING', note: input.submissionNote?.trim() || 'Application submitted by applicant' } },
      },
    });
    for (const letter of letters) {
      const claimed = await tx.fileObject.updateMany({ where: { id: letter.fileId, uploaderId: null, deletedAt: null }, data: { uploaderId: user.id } });
      if (!claimed.count) throw ApiError.conflict('A reference letter was already claimed. Upload it again.');
    }
    if (policy.applicationFeeEnabled && !isApplicationFeeExempt(input.professionalType)) {
      const charge = await createCharge(tx, application.id, 'APPLICATION', policy, new Date(), user.id);
      if (input.membershipPolicy && input.paymentScreenshot) await recordRegistrationPayment(tx, user.id, charge.id, input);
      if (input.waiverReason) {
        await tx.membershipWaiver.create({ data: { chargeId: charge.id, requestId: `registration:${application.id}`, reason: input.waiverReason, requestedBy: user.id } });
        await writeAudit({ actorId: user.id, action: 'MembershipWaiverRequested', entity: `MembershipApplication ${application.id}`, entityId: application.id }, tx);
      }
    }
    await notifyAdmins(tx, { key: `application:${application.id}`, category: 'APPLICATION', entityId: application.id, title: 'New membership application', link: '/admin/members/pending', allAdmins: true });
    await tx.notification.create({
      data: {
        userId: user.id,
        title: 'Application received',
        body: 'Your IFSMHP membership application is pending review.',
        type: 'membership',
      },
    });
    for (const document of documents) {
      await tx.professionalCredential.create({
        data: {
          profileId: profile.id,
          fileId: document.fileId,
          title: registrationDocumentTitle(document.kind),
          issuer: input.institution.trim(),
          credentialType: registrationDocumentType(document.kind),
        },
      });
      const claimed = await tx.fileObject.updateMany({ where: { id: document.fileId, uploaderId: null, deletedAt: null }, data: { uploaderId: user.id } });
      if (!claimed.count) throw ApiError.conflict('A document was already claimed. Upload it again.');
    }
    const photo = documents.find((document) => document.kind === 'PHOTO');
    if (photo) {
      const avatar = await copyStoredImageAsAvatar(photo.file.storageKey, photo.file.originalName);
      avatarKey = avatar.storageKey;
      const record = await tx.fileObject.create({ data: { uploaderId: user.id, ...avatar } });
      await tx.memberProfile.update({ where: { id: profile.id }, data: { avatarFileId: record.id } });
    }
  await writeAudit({
    actorId: user.id,
    actorLabel: user.email,
    actorRole: 'APPLICANT',
    action: 'MembershipApplicationSubmitted',
    entity: `MembershipApplication ${application.id}`,
    severity: 'INFO',
    description: `Membership application ${application.applicationCode} submitted.`,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
  }, tx);

    return { user, application };
  });
  } catch (error) {
    if (avatarKey) await fsp.unlink(assertSafePath(avatarKey)).catch(() => undefined);
    throw error;
  }

  return {
    user: publicUser(result.user),
    applicationId: result.application.id,
    applicationCode: result.application.applicationCode,
    status: result.application.status,
  };
}

export async function login(input: LoginInput, req: Request, res: Response) {
  const email = normalizeEmail(input.email);
  const user = await findLiveUserForSession(email);

  // Password sign-in is retained for administrators only. Members and
  // applicants authenticate with an emailed one-time code.
  if (user && user.role !== 'ADMIN') {
    throw new ApiError(400, 'This account signs in with an email code. Request one to continue.', [
      { field: 'email', message: 'Use the email code sign-in.' },
    ]);
  }

  if (!user || !user.passwordHash || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  if (BLOCKED_STATUSES.includes(user.status)) {
    throw new ApiError(403, 'This account cannot sign in. Contact IFSMHP support.');
  }

  return issueSession(user, req, res, input.remember, user.passwordHash);
}

export type RegistrationStart =
  | {
      verificationRequired: true;
      email: string;
      expiresAt: Date;
      resendAfterSeconds: number;
      resendAfterAt: Date;
    }
  | {
      verificationRequired: false;
      email: string;
      user: ReturnType<typeof publicUser>;
      accessToken: string;
      expiresIn: number;
      applicationId: string;
      applicationCode: string;
      status: string;
    };

/**
 * Step 1 of registration.
 *
 * Student applications are created immediately: a college representative files
 * them and cannot collect a code from every student inbox. Every other
 * professional type still parks the draft on an emailed code, so an unverified
 * signup cannot occupy an address someone else may own. Signing in later still
 * requires a code for every role, including Student.
 */
export async function requestRegistrationOtp(input: RegisterInput, req: Request, res: Response): Promise<RegistrationStart> {
  const email = normalizeEmail(input.email);

  // Only a live account blocks the address. A soft-deleted one must not hold it
  // hostage: the row is invisible to every auth path, so refusing here would
  // make the address permanently unclaimable by anyone, its owner included.
  const existing = await findLiveUser(email);
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists. Sign in instead.', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }
  const snapshot = await currentMembershipPolicy();
  if (input.policyRevision !== undefined && input.policyRevision !== snapshot.revision) throw ApiError.conflict('Membership requirements changed. Refresh the requirements and review your application.');
  await validateMembershipEvidence(input, snapshot.values);
  await assertRegistrationPayment(input, snapshot.values);

  if (skipsRegistrationEmailOtp(input.professionalType)) {
    const registration = await registerApplicant({ ...input, email, membershipPolicy: snapshot }, req);
    await prisma.emailOtp.deleteMany({ where: { email, purpose: 'REGISTER' } });
    const user = await prisma.user.findUnique({
      where: { id: registration.user.id },
      include: { memberProfile: true, membershipApplication: true },
    });
    const session = await issueSession(user!, req, res, false, undefined, 'REGISTRATION');
    return {
      verificationRequired: false,
      email,
      ...session,
      applicationId: registration.applicationId,
      applicationCode: registration.applicationCode,
      status: registration.status,
    };
  }

  const { expiresAt, resendAfterSeconds, resendAfterAt } = await otpService.requestOtp(
    email,
    'REGISTER',
    { payload: jsonPayload({ ...input, email, membershipPolicy: snapshot }), ipAddress: req.ip },
  );

  return { verificationRequired: true, email, expiresAt, resendAfterSeconds, resendAfterAt };
}

/**
 * Step 1 of login — confirm the address belongs to a member, then email a code.
 *
 * The explicit "not registered" response is account enumeration, requested
 * deliberately for usability; the per-IP rate limit and per-email cooldown on
 * this route are what stop it being cheaply scriptable.
 */
export async function requestLoginOtp(email: string, req: Request) {
  const normalized = normalizeEmail(email);
  const user = await findLiveUser(normalized);

  if (!user) {
    throw noSuchAccount();
  }
  if (user.role === 'ADMIN') {
    throw new ApiError(400, 'Administrator accounts sign in with a password.', [
      { field: 'email', message: 'Use password sign-in for this account.' },
    ]);
  }
  if (BLOCKED_STATUSES.includes(user.status)) {
    throw new ApiError(403, 'This account cannot sign in. Contact IFSMHP support.');
  }

  const { expiresAt, resendAfterSeconds, resendAfterAt } = await otpService.requestOtp(
    normalized,
    'LOGIN',
    { ipAddress: req.ip },
  );

  return { email: normalized, expiresAt, resendAfterSeconds, resendAfterAt };
}

/**
 * Re-sends the code for an attempt already under way.
 *
 * Takes the address alone: after a page refresh the registration form is empty,
 * so requiring the draft again would make resend impossible exactly when it is
 * most needed. The draft is already on the live OTP row.
 */
export async function resendOtp(email: string, purpose: 'REGISTER' | 'LOGIN', req: Request) {
  const normalized = normalizeEmail(email);

  if (purpose === 'LOGIN') {
    const user = await findLiveUser(normalized);
    if (!user) {
      throw noSuchAccount();
    }
    // Mirrors requestLoginOtp: the checks that gate the first code have to gate
    // the resend too, or the resend becomes a way around them.
    if (user.role === 'ADMIN') {
      throw new ApiError(400, 'Administrator accounts sign in with a password.', [
        { field: 'email', message: 'Use password sign-in for this account.' },
      ]);
    }
    if (BLOCKED_STATUSES.includes(user.status)) {
      throw new ApiError(403, 'This account cannot sign in. Contact IFSMHP support.');
    }
  }

  const { expiresAt, resendAfterSeconds, resendAfterAt } = await otpService.resendOtp(
    normalized,
    purpose,
    { ipAddress: req.ip },
  );
  return { email: normalized, expiresAt, resendAfterSeconds, resendAfterAt };
}

/**
 * Step 2 of registration — the code is correct, so build the account.
 *
 * Creates the same APPLICANT/PENDING user, profile and application as before;
 * an administrator still reviews it and `approveMember` issues the member ID.
 * The new applicant is signed in so they can watch their application status.
 */
export async function verifyRegistrationOtp(
  email: string,
  code: string,
  req: Request,
  res: Response,
) {
  const verified = await otpService.verifyOtp(email, 'REGISTER', code);
  const draft = verified.payload as RegisterInput | null;

  if (!draft) {
    throw new ApiError(422, 'That registration could not be found. Please start again.');
  }

  const registration = await registerApplicant({ ...draft, email: verified.email }, req);

  const user = await prisma.user.findUnique({
    where: { id: registration.user.id },
    include: { memberProfile: true, membershipApplication: true },
  });
  const session = await issueSession(user!, req, res);

  return { ...session, ...registration };
}

/** Step 2 of login — the code is correct, so start a session. */
export async function verifyLoginOtp(email: string, code: string, req: Request, res: Response) {
  const verified = await otpService.verifyOtp(email, 'LOGIN', code);

  const user = await findLiveUserForSession(verified.email);
  if (!user) throw noSuchAccount();
  if (BLOCKED_STATUSES.includes(user.status)) {
    throw new ApiError(403, 'This account cannot sign in. Contact IFSMHP support.');
  }

  return issueSession(user, req, res);
}

export async function refresh(req: Request, res: Response) {
  const refreshToken = req.cookies?.refreshToken as string | undefined;
  if (!refreshToken) throw new ApiError(401, 'Missing refresh token');

  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(refreshToken) },
    include: { user: { include: { memberProfile: true, membershipApplication: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.deletedAt) {
    throw new ApiError(401, 'Invalid or expired refresh token');
  }
  if (session.user.status !== 'ACTIVE' && session.user.role !== 'APPLICANT') {
    throw new ApiError(403, 'Account is not active');
  }

  const nextRefresh = randomToken(48);
  const expiresAt = addDays(new Date(), env.REFRESH_TOKEN_TTL_DAYS);
  // Revocation or another rotation may happen after the initial read. Only
  // the still-current, eligible session may install a replacement cookie.
  const rotated = await prisma.session.updateMany({
    where: { id: session.id, tokenHash: sha256(refreshToken), revokedAt: null, expiresAt: { gt: new Date() },
      user: { deletedAt: null, OR: [{ status: 'ACTIVE' }, { role: 'APPLICANT' }] } },
    data: { tokenHash: sha256(nextRefresh), expiresAt },
  });
  if (!rotated.count) throw new ApiError(401, 'Invalid or expired refresh token');

  res.cookie('refreshToken', nextRefresh, { ...refreshCookieOptions(), expires: expiresAt });
  return {
    user: publicUser(session.user),
    accessToken: signAccessToken({ sub: session.userId, sessionId: session.id, role: session.user.role }),
    expiresIn: env.ACCESS_TOKEN_TTL_MINUTES * 60,
  };
}

export async function logout(req: Request, res: Response) {
  const refreshToken = req.cookies?.refreshToken as string | undefined;
  if (refreshToken) {
    await prisma.$transaction(async tx => {
      const session = await tx.session.findUnique({ where: { tokenHash: sha256(refreshToken) } });
      if (!session) return;
      const revoked = await tx.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
      if (revoked.count) await writeAudit({ actorId: session.userId, action: 'Logout', entity: `User ${session.userId}` }, tx);
    });
  }
  res.clearCookie('refreshToken', refreshCookieOptions());
  return { loggedOut: true };
}

export async function me(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { memberProfile: true, membershipApplication: true } });
  if (!user) throw new ApiError(401, 'Invalid or expired credentials');
  // Keyed under `user` so /auth/me matches /auth/login, which also returns the
  // session user at `data.user`. Returning it bare made the client read
  // `data.user` as undefined and treat a valid session as logged out.
  return { user: publicUser(user) };
}

export async function forgotPassword(email: string) {
  const user = await findLiveUser(normalizeEmail(email));
  if (user) {
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(randomToken(32)),
        expiresAt: addHours(new Date(), 1),
      },
    });
  }
  return { accepted: true };
}

export async function resetPassword(token: string, password: string) {
  const tokenHash = sha256(token);
  const reset = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  if (!reset || reset.usedAt || reset.expiresAt <= new Date()) {
    throw new ApiError(422, 'Password reset link is invalid or expired');
  }
  const owner = await prisma.user.findUniqueOrThrow({ where: { id: reset.userId } });
  if (owner.role === 'ADMIN') newAdminPassword.parse(password);
  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${reset.userId} FOR UPDATE`;
    const consumed = await tx.passwordResetToken.updateMany({ where: { id: reset.id, usedAt: null, expiresAt: { gt: new Date() } }, data: { usedAt: new Date() } });
    if (!consumed.count) throw ApiError.unprocessable('Password reset link is invalid or expired');
    await tx.user.update({ where: { id: reset.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
    await tx.session.updateMany({ where: { userId: reset.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await writeAudit({ actorId: reset.userId, action: 'PasswordReset', entity: `User ${reset.userId}`, metadata: { changedFields: ['password'] } }, tx);
  });
  return { reset: true };
}
