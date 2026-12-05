import { referralSchema, fileClaimSchema, waiverReason, paymentReference, hidesAcademicBackground, isAwardNominee, isRetiredProfessionalType, isSchoolStudent, skipsRegistrationEmailOtp } from '../domain/membership';
import { COMMEMORATIVE_AWARD_LABELS } from '../domain/award-nomination';
import { securityAudit } from '../services/audit.service';
import { sendFailure } from '../utils/apiResponse';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { requireAuth } from '../middleware/auth';
import rateLimit from 'express-rate-limit';
import * as authService from '../services/auth.service';
import { memberAddressSchema, memberNameSchema, validateRegistrationNames } from '../domain/member-profile';

const router = Router({ mergeParams: true });

/**
 * Auth routes — Public (rate-limited), except /me which requires auth.
 *
 * Members and applicants authenticate with a one-time code emailed to them:
 * POST /otp/request then POST /otp/verify, for both registration and login.
 * POST /login remains for administrators, who keep password sign-in.
 *
 * Per architecture §I, authentication tokens:
 *  - Access tokens: short-lived. Refresh tokens: rotated, stored server-side.
 *  - Refresh rotation with reuse-detection on compromise.
 */

const loginSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  remember: z.boolean().optional(),
}).strict();

const registerFields = z.object({
  fullName: z.string().min(2).max(120),
  firstName: memberNameSchema.optional(),
  lastName: memberNameSchema.optional(),
  communicationAddress: memberAddressSchema,
  permanentAddress: memberAddressSchema.optional(),
  email: z.string().email('Invalid email format'),
  professionalType: z.string().trim().min(2).max(120).refine((value) => !isRetiredProfessionalType(value), 'Select a professional type from the list. Others is no longer accepted.').refine((value) => !isAwardNominee(value), 'Select a professional type from the list.'),
  institution: z.string().trim().max(200),
  credentials: z.string().trim().max(5000),
  education: z.string().trim().max(5000).optional(),
  researchInterests: z.array(z.enum(COMMEMORATIVE_AWARD_LABELS, { errorMap: () => ({ message: 'Select a commemorative award.' }) })).min(1, 'Select at least one commemorative award.').refine((items) => new Set(items).size === items.length, 'Select each award only once.'),
  country: z.string().max(120).optional(),
  phone: z.string().max(40).optional(),
  documents: z.array(z.object({
    kind: z.enum(['CV', 'CREDENTIAL', 'PHOTO']),
    fileId: z.string().min(1),
    claimToken: z.string().min(20),
  }).strict()).max(3).default([]),
  policyRevision: z.number().int().nonnegative().optional(),
  referrals: z.array(referralSchema).max(5).optional(),
  referenceLetters: z.array(fileClaimSchema).max(5).optional(),
  waiverReason: waiverReason.optional(),
  paymentReference: paymentReference.optional(),
  paymentScreenshot: z.object({ fileId: z.string().min(1), claimToken: z.string().min(20) }).strict().optional(),
  agreeTerms: z.literal(true, { invalid_type_error: 'You must agree to the terms' }),
}).strict();

function refineApplicantDetail(value: { professionalType: string; institution: string; credentials: string }, ctx: z.RefinementCtx) {
  if (isSchoolStudent(value.professionalType)) return;
  if (value.institution.length < 2) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['institution'], message: 'Type of Professional Organization / Independent Professionals is required' });
  if (hidesAcademicBackground(value.professionalType)) return;
  if (value.credentials.length < 10) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['credentials'], message: 'Please briefly describe your credentials' });
}

/**
 * OTP request accepts either a login (email alone) or a registration draft.
 * The discriminated union means a REGISTER request is fully validated up front,
 * so an invalid application can never reach the point of sending an email.
 */
const otpRequestSchema = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('LOGIN'), email: z.string().email('Enter a valid email address') }).strict(),
  registerFields.extend({ purpose: z.literal('REGISTER') }).strict(),
]).superRefine((value, ctx) => {
  if (value.purpose !== 'REGISTER') return;
  validateRegistrationNames(value, ctx);
  refineApplicantDetail(value, ctx);
});

/** Resend needs only the address — the draft is already on the live OTP row. */
const otpResendSchema = z.object({
  purpose: z.enum(['REGISTER', 'LOGIN']),
  email: z.string().email('Enter a valid email address'),
}).strict();

const otpVerifySchema = z.object({
  purpose: z.enum(['REGISTER', 'LOGIN']),
  email: z.string().email('Enter a valid email address'),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
}).strict();

// Coarse per-IP backstop. The tight controls are per email address, in
// otp.service.ts — a 60s resend cooldown, a cap on resends, and a cap on wrong
// attempts — and those a rotating IP cannot bypass.
//
// Kept deliberately looser than the per-email limits because an IP is a poor
// identifier: an institution behind NAT shares one egress address across every
// member, so a tight per-IP cap locks out real colleagues before it meaningfully
// slows an attacker, who can just rotate addresses.
const authLimiter = (options: { max: number; windowMs: number }) => rateLimit({ ...options, handler: async (req, res) => {
  await securityAudit({ action: 'AuthenticationThrottled', actorRole: 'UNAUTHENTICATED', entity: 'Authentication', outcome: 'DENIED', ipAddress: req.ip, userAgent: req.get('user-agent') });
  sendFailure(res, 429, 'Too many requests, please try again later.');
} });
const otpRequestLimiter = authLimiter({ max: 20, windowMs: 15 * 60 * 1000 });
// A college representative files many Student applications from one network, and
// those requests do not send a code. Keep login and every other registration on
// the tighter cap above.
const studentRegistrationLimiter = authLimiter({ max: 120, windowMs: 15 * 60 * 1000 });
const otpVerifyLimiter = authLimiter({ max: 30, windowMs: 15 * 60 * 1000 });

function limitOtpRequest(req: Request, res: Response, next: NextFunction) {
  const body = req.body as { purpose?: unknown; professionalType?: unknown };
  const studentRegistration = body?.purpose === 'REGISTER' && typeof body.professionalType === 'string' && skipsRegistrationEmailOtp(body.professionalType);
  const limiter = studentRegistration ? studentRegistrationLimiter : otpRequestLimiter;
  return limiter(req, res, next);
}

const forgotSchema = z.object({ email: z.string().email() }).strict();
const resetSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(8),
}).strict();

router.post(
  '/login',
  authLimiter({ max: 20, windowMs: 15 * 60 * 1000 }),
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const data = await authService.login(req.body, req, res);
    sendSuccess(res, data, 'Logged in successfully');
  })
);

/** First send. REGISTER carries the full application, validated before any email goes out. Student applications are created here; every other type receives a code. */
router.post(
  '/otp/request',
  limitOtpRequest,
  validate({ body: otpRequestSchema }),
  asyncHandler(async (req, res) => {
    if (req.body.purpose !== 'REGISTER') {
      const data = await authService.requestLoginOtp(req.body.email, req);
      sendSuccess(res, data, 'Verification code sent');
      return;
    }
    const data = await authService.requestRegistrationOtp(req.body, req, res);
    switch (data.verificationRequired) {
      case false:
        sendSuccess(res, data, 'Application submitted successfully', 201);
        return;
      case true:
        sendSuccess(res, data, 'Verification code sent');
        return;
      default: {
        const unexpected: never = data;
        throw unexpected;
      }
    }
  })
);

/**
 * Resend for an attempt already under way, addressed by email alone so it still
 * works after the page has been refreshed and the form is empty.
 */
router.post(
  '/otp/resend',
  otpRequestLimiter,
  validate({ body: otpResendSchema }),
  asyncHandler(async (req, res) => {
    const data = await authService.resendOtp(req.body.email, req.body.purpose, req);
    sendSuccess(res, data, 'Verification code sent');
  })
);

router.post(
  '/otp/verify',
  otpVerifyLimiter,
  validate({ body: otpVerifySchema }),
  asyncHandler(async (req, res) => {
    const { email, code, purpose } = req.body;
    if (purpose === 'REGISTER') {
      const data = await authService.verifyRegistrationOtp(email, code, req, res);
      sendSuccess(res, data, 'Application submitted successfully', 201);
      return;
    }
    const data = await authService.verifyLoginOtp(email, code, req, res);
    sendSuccess(res, data, 'Logged in successfully');
  })
);

router.post(
  '/logout',
  authLimiter({ max: 30, windowMs: 15 * 60 * 1000 }),
  asyncHandler(async (req, res) => {
    const data = await authService.logout(req, res);
    sendSuccess(res, data, 'Logged out');
  })
);

router.post(
  '/refresh',
  authLimiter({ max: 30, windowMs: 15 * 60 * 1000 }),
  asyncHandler(async (req, res) => {
    const data = await authService.refresh(req, res);
    sendSuccess(res, data, 'Token refreshed');
  })
);

router.post(
  '/forgot-password',
  authLimiter({ max: 5, windowMs: 60 * 60 * 1000 }),
  validate({ body: forgotSchema }),
  asyncHandler(async (req, res) => {
    const data = await authService.forgotPassword(req.body.email);
    sendSuccess(res, data, 'If the email exists, reset instructions will be sent.');
  })
);

router.post(
  '/reset-password',
  authLimiter({ max: 10, windowMs: 60 * 60 * 1000 }),
  validate({ body: resetSchema }),
  asyncHandler(async (req, res) => {
    const data = await authService.resetPassword(req.body.token, req.body.password);
    sendSuccess(res, data, 'Password reset successfully');
  })
);

/**
 * GET /me — current session introspection. Requires valid access token.
 * Frontend uses this on hard refresh / route guard to restore role/status
 * instead of trusting localStorage.
 */
router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await authService.me(req.user!.id);
    sendSuccess(res, data, 'Current session');
  })
);

export default router;
