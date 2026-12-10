import { writeAudit } from '../services/audit.service';
import * as auditLog from '../services/audit-log.service';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { ProjectStatus, PublicationStatus, SupportStatus } from '@prisma/client';
import { env } from '../config';
import { requireAuth, requireRole, requireVerifiedSession } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { ApiError } from '../utils/ApiError';
import { sendSuccess } from '../utils/apiResponse';
import { asyncHandler } from '../utils/asyncHandler';
import { importAwardNomineeWorkbook, AWARD_NOMINEE_IMPORT_MAX_BYTES } from '../services/award-nominee-import.service';
import { importStudentWorkbook, STUDENT_IMPORT_MAX_BYTES, studentImportTemplate } from '../services/student-import.service';
import * as service from '../services/platform.service';
import * as reports from '../services/reports.service';
import * as supportService from '../services/support.service';
import { paginationQuerySchema } from '../utils/pagination';
import * as events from '../services/events.service';
import { eventFields } from '../domain/event-input';
import { memberAddressSchema, memberNameSchema } from '../domain/member-profile';

const router = Router({ mergeParams: true });

const idParams = z.object({ id: z.string().min(1) });
const noteBody = z.object({
  reviewNotes: z.string().max(4000).optional(),
  reason: z.string().max(4000).optional(),
  comment: z.string().max(4000).optional(),
  response: z.string().max(4000).optional(),
});
const PROJECT_STATUS_VALUES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED', 'ARCHIVED'] as const;
/** Display labels the projects grid filters by, mirroring projectStatusLabel. */
const PROJECT_STATUS_LABELS = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Published', 'Archived'] as const;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

/**
 * Validated here because labelToProjectStatus falls back to DRAFT on an
 * unrecognized label — an unchecked typo would quietly return the wrong set.
 */
const projectListQuery = z.object({
  q: z.string().max(200).optional(),
  search: z.string().max(200).optional(),
  status: z.enum(['All', ...PROJECT_STATUS_LABELS]).optional(),
  category: z.string().max(120).optional(),
  priority: z.string().max(40).optional(),
  member: z.string().max(200).optional(),
  submittedFrom: isoDate.optional(),
  submittedTo: isoDate.optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** A rejection must explain itself; every other note stays optional. */
const rejectionNote = z.string().trim().min(service.REJECTION_NOTE_MIN, 'Explain the decision in at least 10 characters').max(4000);
const projectRejectBody = z
  .object({ reviewNotes: rejectionNote.optional(), reason: rejectionNote.optional() })
  .refine((value) => Boolean(value.reviewNotes ?? value.reason), {
    path: ['reviewNotes'],
    message: 'Review notes are required when rejecting a project',
  });

const projectStatusBody = noteBody
  .extend({ status: z.enum(PROJECT_STATUS_VALUES) })
  .refine(
    (value) => value.status !== 'REJECTED' || (value.reviewNotes ?? value.reason ?? '').trim().length >= service.REJECTION_NOTE_MIN,
    { path: ['reviewNotes'], message: 'Review notes are required when rejecting a project' },
  );

/**
 * Matches the member-side limit; bodies render as text, never HTML. `.strict()`
 * so an unsupported key is a 422 rather than being silently dropped — this one
 * used to swallow fileIds without a word.
 */
const messageBody = z.object({
  body: z.string().trim().min(1).max(10000),
  /** Admin-only note, never shown to the member. */
  internal: z.boolean().optional(),
  /** Ids from POST /files/upload. Ownership is re-checked in the service. */
  fileIds: z.array(z.string()).max(5, 'Attach no more than 5 files').default([]),
  links: z.array(z.object({
    url: z.string().max(2048).url('Enter a valid URL').refine(
      (value) => /^https?:\/\//i.test(value),
      'Use an HTTP or HTTPS URL',
    ),
    label: z.string().max(200).optional(),
  })).max(5, 'Add no more than 5 links').default([]),
}).strict();
const inquiryReplyBody = z.object({ text: z.string().min(1).max(8000) });

router.use(requireAuth, requireRole('ADMIN'));
router.use('/audit-log', requireVerifiedSession);

const studentImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: STUDENT_IMPORT_MAX_BYTES, files: 1 },
});
const studentImportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  message: { success: false, message: 'Too many student imports. Try again later.', errors: [] },
});
const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function parseStudentImport(uploadMiddleware: RequestHandler, tooLarge = 'Upload an Excel file under 1 MB.'): RequestHandler {
  return (req, res, next) => {
    uploadMiddleware(req, res, (error) => {
      if (error instanceof multer.MulterError) {
        const message = error.code === 'LIMIT_FILE_SIZE'
          ? tooLarge
          : 'Could not process the uploaded file.';
        next(new ApiError(422, message, [{ field: 'file', message }], { reason: error.code }));
        return;
      }
      next(error);
    });
  };
}

router.get('/students/import-template', studentImportLimiter, asyncHandler(async (_req, res) => {
  const body = studentImportTemplate();
  res.setHeader('Content-Type', workbookType);
  res.setHeader('Content-Disposition', 'attachment; filename="ifsmhp-students.xlsx"');
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(body);
}));

router.post('/students/import', studentImportLimiter, parseStudentImport(studentImportUpload.single('file')), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file || !file.originalname.toLowerCase().endsWith('.xlsx')) {
    throw ApiError.unprocessable('Choose an Excel workbook (.xlsx).', [{ field: 'file', message: 'Choose an Excel workbook (.xlsx).' }]);
  }
  sendSuccess(res, await importStudentWorkbook(file.buffer, req), 'Student import finished');
}));

const awardNomineeImportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: AWARD_NOMINEE_IMPORT_MAX_BYTES, files: 1 },
});
const awardNomineeImportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  keyGenerator: (req) => req.user?.id ?? 'anonymous',
  message: { success: false, message: 'Too many nomination imports. Try again later.', errors: [] },
});

router.post('/members/import-award-nominees', awardNomineeImportLimiter, parseStudentImport(awardNomineeImportUpload.single('file'), 'Upload an Excel file under 2 MB.'), asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file || !file.originalname.toLowerCase().endsWith('.xlsx')) {
    throw ApiError.unprocessable('Choose an Excel workbook (.xlsx).', [{ field: 'file', message: 'Choose an Excel workbook (.xlsx).' }]);
  }
  const result = await importAwardNomineeWorkbook(file.buffer, req);
  const created = result.rows.filter((row) => row.status === 'created').length;
  await writeAudit({
    actorId: req.user!.id,
    action: 'AwardNomineeImported',
    entity: 'Award nominee import',
    entityType: 'MembershipApplication',
    outcome: 'SUCCEEDED',
    metadata: { rows: result.rows.length, count: created },
  });
  sendSuccess(res, result, 'Award nominee import finished');
}));

router.get('/stats', asyncHandler(async (_req, res) => {
  sendSuccess(res, await service.adminStats(), 'CRO dashboard statistics loaded');
}));

router.get('/members', asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminMembers(req), 'Member list');
}));

router.get('/members/export', asyncHandler(async (req, res) => {
  const workbook = await service.exportAdminMembers(req);
  const filtered = req.query.scope !== 'all' && Object.entries(req.query).some(([key, value]) => key !== 'format' && key !== 'scope' && String(value ?? '').trim() !== '');
  await writeAudit({ actorId: req.user!.id, action: 'MemberDirectoryExported', entity: 'Member directory', outcome: 'ACCESS_GRANTED', metadata: { rows: workbook.rows, searchApplied: filtered } });
  res.setHeader('Content-Type', workbook.format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(workbook.filename)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(workbook.body);
}));

const applicantEditBody = z.object({
  firstName: memberNameSchema.optional(),
  lastName: memberNameSchema.optional(),
  professionalTitle: z.string().trim().min(2).max(120).optional(),
  professionalType: z.string().trim().min(2).max(120).optional(),
  institution: z.string().trim().min(2).max(200).optional(),
  country: z.string().trim().max(80).nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  communicationAddress: memberAddressSchema,
  permanentAddress: memberAddressSchema,
}).strict();

router.get('/members/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminMemberDetail(req.params.id!), 'Member application details');
}));

router.patch('/members/:id', requireVerifiedSession, validate({ params: idParams, body: applicantEditBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.updateApplicantByAdmin(req.params.id!, req.user!.id, req.body), 'Application updated');
}));

router.post('/members/:id/resend-approval-email', validate({ params: idParams }), asyncHandler(async (req, res) => {
  const data = await service.resendApprovalEmail(req.params.id!, req.user!.id);
  sendSuccess(res, data, data.emailSent ? 'Acknowledgement email sent' : 'Acknowledgement email could not be sent');
}));

router.post('/members/:id/certificate-email', validate({ params: idParams }), asyncHandler(async (req, res) => {
  const data = await service.emailMembershipCertificate(req.params.id!, req.user!.id);
  sendSuccess(res, data, data.emailSent ? 'Membership certificate emailed' : 'Membership certificate could not be emailed');
}));

router.post('/members/:id/review', validate({ params: idParams, body: noteBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.reviewMember(req.params.id!, req.user!.id, req.body.reviewNotes), 'Application moved to review');
}));

router.post('/members/:id/approve', requireVerifiedSession, validate({ params: idParams, body: noteBody.extend({
  memberId: z.string().max(100).optional(),
  approveWithoutPayment: z.boolean().optional(),
  approveRetiredType: z.boolean().optional(),
}) }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.approveMember(req.params.id!, req.user!.id, req.body.reviewNotes, req.body.memberId, {
    approveWithoutPayment: req.body.approveWithoutPayment,
    approveRetiredType: req.body.approveRetiredType,
  }), 'Membership approved and permanent ID issued');
}));

router.post('/members/:id/reject', validate({ params: idParams, body: noteBody.extend({ reason: z.string().min(10).max(4000) }) }), asyncHandler(async (req, res) => {
  const data = await service.rejectMember(req.params.id!, req.user!.id, req.body.reason, req.body.reviewNotes);
  sendSuccess(res, data, data.emailSent ? 'Application rejected and the reason was emailed' : 'Application rejected');
}));

router.post('/members/:id/rejection-email', validate({ params: idParams }), asyncHandler(async (req, res) => {
  const data = await service.sendRejectionNotice(req.params.id!, req.user!.id);
  sendSuccess(res, data, data.emailSent ? 'Rejection notice sent' : 'Rejection notice could not be sent');
}));

router.get('/projects', validate({ query: projectListQuery }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminProjects(req), 'Projects list');
}));

router.get('/projects/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminProjectDetail(req.params.id!), 'Project detail');
}));

const transitionProject = (next: ProjectStatus, message: string) =>
  asyncHandler(async (req, res) => {
    sendSuccess(res, await service.transitionProject(req.params.id!, req.user!.id, next, req.body?.reviewNotes ?? req.body?.reason), message);
  });

router.post('/projects/:id/approve', validate({ params: idParams, body: noteBody }), transitionProject('APPROVED', 'Project approved'));
router.post('/projects/:id/reject', validate({ params: idParams, body: projectRejectBody }), transitionProject('REJECTED', 'Project rejected'));
router.patch('/projects/:id/status', validate({ params: idParams, body: projectStatusBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.transitionProject(req.params.id!, req.user!.id, req.body.status, req.body.reviewNotes ?? req.body.reason), 'Project status updated');
}));

/**
 * Publications review — its own schemas throughout. The projects block above
 * validates `reviewNotes`; these routes read `comment`, and the two modules
 * have different status sets and different review policies.
 */
const PUBLICATION_STATUS_VALUES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PUBLISHED'] as const;
/** Display labels the publications grid filters by, mirroring publicationStatusLabel. */
const PUBLICATION_STATUS_LABELS = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Published'] as const;

/**
 * Validated because labelToPublicationStatus falls back to DRAFT on an
 * unrecognized label — an unchecked typo would quietly return the wrong set.
 */
const publicationListQuery = z.object({
  q: z.string().max(200).optional(),
  search: z.string().max(200).optional(),
  status: z.enum(['All', ...PUBLICATION_STATUS_LABELS]).optional(),
  category: z.string().max(120).optional(),
  member: z.string().max(200).optional(),
  queue: z.enum(['review', 'published', 'all']).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/** A rejected manuscript must say why; every other editorial note stays optional. */
const publicationRejectBody = z.object({
  comment: z
    .string()
    .trim()
    .min(service.PUBLICATION_REJECTION_NOTE_MIN, `Explain the decision in at least ${service.PUBLICATION_REJECTION_NOTE_MIN} characters`)
    .max(4000),
});

const publicationStatusBody = z
  .object({ status: z.enum(PUBLICATION_STATUS_VALUES), comment: z.string().max(4000).optional() })
  .refine(
    (value) => value.status !== 'REJECTED' || (value.comment ?? '').trim().length >= service.PUBLICATION_REJECTION_NOTE_MIN,
    { path: ['comment'], message: 'Reviewer notes are required when rejecting a publication' },
  );

router.get('/publications', validate({ query: publicationListQuery }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminPublications(req), 'Publications list');
}));

router.get('/publications/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminPublicationDetail(req.params.id!), 'Publication detail');
}));

const transitionPublication = (next: PublicationStatus, message: string) =>
  asyncHandler(async (req, res) => {
    sendSuccess(res, await service.transitionPublication(req.params.id!, req.user!.id, next, req.body?.comment ?? req.body?.reason), message);
  });

router.post('/publications/:id/approve', validate({ params: idParams, body: noteBody }), transitionPublication('APPROVED', 'Publication approved'));
router.post('/publications/:id/reject', validate({ params: idParams, body: publicationRejectBody }), transitionPublication('REJECTED', 'Publication rejected'));
router.post('/publications/:id/publish', validate({ params: idParams, body: noteBody }), transitionPublication('PUBLISHED', 'Publication published'));
router.post('/publications/:id/unpublish', validate({ params: idParams, body: noteBody }), transitionPublication('APPROVED', 'Publication removed from public listing'));

/**
 * Any other legal move in the publication state machine — in practice starting
 * a review (Submitted → Under Review), which the four named routes above do not
 * cover even though the service has always permitted it.
 */
router.patch('/publications/:id/status', validate({ params: idParams, body: publicationStatusBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.transitionPublication(req.params.id!, req.user!.id, req.body.status, req.body.comment), 'Publication status updated');
}));

router.get('/support', asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminSupport(req), 'Support tickets');
}));

const transitionSupport = (next: SupportStatus, message: string) =>
  asyncHandler(async (req, res) => {
    sendSuccess(res, await service.transitionSupport(req.params.id!, req.user!.id, next, req.body?.response ?? req.body?.reason ?? req.body?.reviewNotes, req.body?.expectedUpdatedAt), message);
  });

router.get('/support/assignees', asyncHandler(async (_req, res) => sendSuccess(res, await supportService.assignableAdmins(), 'Administrators')));
router.get('/support/:id', asyncHandler(async (req, res) => sendSuccess(res, await supportService.supportDetail(req.params.id!), 'Support request')));
router.patch('/support/:id', validate({ body: supportService.updateBody }), asyncHandler(async (req, res) => sendSuccess(res, await supportService.updateSupport(req.params.id!, req.user!.id, req.body), 'Request updated')));
router.post('/support/:id/messages', validate({ body: messageBody }), asyncHandler(async (req, res) => {
  const conversationId = await supportService.conversationForSupport(req.params.id!);
  sendSuccess(res, await service.postAdminMessage(req.user!.id, conversationId, req.body), 'Reply sent', 201);
}));
router.post('/support/:id/review', validate({ params: idParams, body: supportService.decisionBody }), transitionSupport('UNDER_REVIEW', 'Review started'));
router.post('/support/:id/approve', validate({ params: idParams, body: supportService.decisionBody }), transitionSupport('APPROVED', 'Support approved'));
router.post('/support/:id/reject', validate({ params: idParams, body: supportService.decisionBody }), transitionSupport('REJECTED', 'Support declined'));
router.post('/support/:id/complete', validate({ params: idParams, body: supportService.decisionBody }), transitionSupport('COMPLETED', 'Support resolved'));

router.get('/conversations', asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminConversations(req.user!.id, req), 'Conversations list');
}));

router.get('/conversations/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  // No viewer id: an admin may read any thread, internal notes included.
  sendSuccess(res, await service.adminConversationDetail(req.params.id!), 'Conversation detail');
}));

router.post('/conversations/:id/messages', validate({ params: idParams, body: messageBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.postAdminMessage(req.user!.id, req.params.id!, req.body), 'CRO reply posted');
}));

router.post('/conversations/:id/read', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.markConversationRead(req.user!.id, req.params.id!), 'Conversation marked read');
}));

router.get('/events', validate({ query: events.eventQuery }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.listEvents(events.eventQuery.parse(req.query)), 'Events list');
}));

router.post('/events', validate({ body: eventFields.partial() }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.saveEvent(req.user!.id, req.body), 'Event created', 201);
}));

router.get('/events/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.adminEventDetail(req.params.id!), 'Event detail');
}));

router.patch('/events/:id', validate({ params: idParams, body: eventFields.partial() }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.saveEvent(req.user!.id, req.body, req.params.id!), 'Event updated');
}));

router.post('/events/:id/publish', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.publishEvent(req.user!.id, req.params.id!), 'Event published');
}));
router.post('/events/:id/cancel', validate({ params: idParams, body: events.cancelBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.cancelEvent(req.params.id!, req.body, req.user!.id), 'Event cancelled');
}));
router.delete('/events/:id', validate({ params: idParams }), asyncHandler(async (req, res) => {
  sendSuccess(res, await events.deleteEvent(req.params.id!, req.user!.id), 'Event deleted');
}));

router.get('/inquiries', asyncHandler(async (req, res) => {
  sendSuccess(res, await service.adminInquiries(req), 'Inquiries list');
}));

router.post('/inquiries/:id/reply', validate({ params: idParams, body: inquiryReplyBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.replyInquiry(req.params.id!, req.user!.id, req.body.text), 'Inquiry reply sent');
}));

router.post('/inquiries/:id/close', validate({ params: idParams, body: noteBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.changeInquiryStatus(req.params.id!, req.user!.id, 'CLOSED', req.body?.reason), 'Inquiry closed');
}));

router.post('/inquiries/:id/spam', validate({ params: idParams, body: noteBody }), asyncHandler(async (req, res) => {
  sendSuccess(res, await service.changeInquiryStatus(req.params.id!, req.user!.id, 'SPAM', req.body?.reason), 'Marked as spam');
}));


router.get('/gallery', asyncHandler(async (req, res) => {
  sendSuccess(res, await service.gallery(req, true), 'Gallery assets');
}));

router.get('/audit-log/summary', asyncHandler(async (_req, res) => { res.setHeader('Cache-Control', 'private, no-store'); sendSuccess(res, await auditLog.auditSummary(), 'Audit summary'); }));
router.get('/audit-log/options', asyncHandler(async (_req, res) => { res.setHeader('Cache-Control', 'private, no-store'); sendSuccess(res, await auditLog.auditOptions(), 'Audit options'); }));
router.get('/audit-log/export', asyncHandler(async (req, res) => auditLog.auditExport(req.user!.id, req.query, res)));
router.get('/audit-log', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccess(res, await auditLog.auditList(req.query), 'Audit log page');
}));

/**
 * Reporting.
 *
 * `from`/`to` are optional everywhere and default to the trailing 30 days,
 * matching the page's default period. Running a report writes a ReportRun, so
 * it is a POST — the previous GET stub returned a hardcoded empty result and
 * had no callers.
 */
const reportRange = z.object({ from: isoDate.optional(), to: isoDate.optional() });
const reportKeyParams = z.object({ reportKey: z.string().min(1).max(64) });

router.get('/reports', validate({ query: reportRange }), asyncHandler(async (req, res) => {
  const range = reports.resolveRange(req.query as { from?: string; to?: string });
  sendSuccess(res, await reports.reportCatalog(range), 'Reports overview');
}));

router.get(
  '/reports/:reportKey',
  validate({ params: reportKeyParams, query: reportRange.merge(paginationQuerySchema.partial()) }),
  asyncHandler(async (req, res) => {
    const range = reports.resolveRange(req.query as { from?: string; to?: string });
    sendSuccess(res, await reports.reportRows(req.params.reportKey!, range, service.parsePage(req)), 'Report rows');
  })
);

router.get('/reports/:reportKey/export', validate({ params: reportKeyParams, query: reportRange }), asyncHandler(async (req, res) => {
  const range = reports.resolveRange(req.query as { from?: string; to?: string });
  const csv = await reports.reportCsv(req.params.reportKey!, range);
  await writeAudit({ actorId: req.user!.id, action: 'ReportExported', entity: `Report ${req.params.reportKey}`, outcome: 'ACCESS_GRANTED', metadata: { from: range.from, to: range.to } });
  // Written directly rather than through sendSuccess, which would wrap it in
  // the JSON envelope.
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(csv.filename)}`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv.body);
}));

router.post('/reports/:reportKey/run', validate({ params: reportKeyParams, query: reportRange }), asyncHandler(async (req, res) => {
  const range = reports.resolveRange(req.query as { from?: string; to?: string });
  sendSuccess(res, await reports.runReport(req.params.reportKey!, range, req.user!.id), 'Report generated');
}));



export default router;
