import { publicMembershipPolicy } from '../services/membership-policy.service';
import { handleRazorpayWebhook } from '../services/razorpay.service';
import { publicSettings } from '../services/settings.service';
import fs from 'node:fs';
import { promises as fsp } from 'node:fs';
import { Router } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { sendSuccess } from '../utils/apiResponse';
import { ApiError } from '../utils/ApiError';
import { assertSafePath } from '../utils/fileStorage';
import * as service from '../services/platform.service';
import { listPublicEvents, publicEventDetail, publicEventCalendar, publicEventCover } from '../services/public-events.service';

const router = Router({ mergeParams: true });
router.get('/membership-policy', asyncHandler(async (_req, res) => { res.setHeader('Cache-Control', 'no-store'); sendSuccess(res, await publicMembershipPolicy()); }));
router.post('/razorpay/webhook', asyncHandler(async (req, res) => {
  const raw = (req as typeof req & { rawBody?: Buffer }).rawBody;
  if (!raw) { res.status(400).json({ success: false }); return; }
  const accepted = await handleRazorpayWebhook(raw, req.header('x-razorpay-signature') ?? '');
  res.status(accepted ? 200 : 400).json({ success: accepted });
}));
router.get('/members', asyncHandler(async (req, res) => {
  const query = String(req.query.q ?? '').trim();
  // A page or limit asks for the directory, including a name or member-ID filter.
  // A bare `q` stays the short listing check used by existing clients.
  const directory = !query || req.query.page !== undefined || req.query.limit !== undefined;
  const data = directory
    ? await service.publicMemberDirectory(req.query)
    : await service.publicMemberLookup(req.query.q);
  res.setHeader('Cache-Control', service.publicMemberCacheControl());
  sendSuccess(res, data, directory ? 'Registered members' : 'Member listing');
}));
router.get('/settings', asyncHandler(async (_req, res) => { res.setHeader('Cache-Control', 'no-store'); sendSuccess(res, await publicSettings()); }));

/**
 * Public, unauthenticated content endpoints.
 *
 * Policy (§B.2 / §C): Public visitors see ONLY status=PUBLISHED records.
 *  - Admin-only fields like reviewNotes, internalNotes are ALWAYS stripped
 *    in the service serializer — never trusted to the UI to hide (R4).
 *  - Drafts / Under Review / Rejected are invisible to any unauthenticated call.
 */

router.get(
  '/publications',
  asyncHandler(async (req, res) => {
    const data = await service.publicPublications(req);
    sendSuccess(res, data, 'Published research loaded');
  })
);

router.get(
  '/publications/:slugOrId',
  asyncHandler(async (req, res) => {
    const publication = await service.publicPublicationDetail(req.params.slugOrId!, req);
    sendSuccess(res, { publication }, 'Published work detail');
  })
);

/**
 * The manuscript of a published paper, served to anyone.
 *
 * Publishing is what grants this access — the same gate that already makes the
 * abstract and full text public — so the FileObject stays PRIVATE and the
 * authenticated `/files/:id/download` ACL is untouched. Event covers below
 * have their own publication-scoped anonymous access gate.
 *
 * `?inline=1` renders the PDF in the browser ("Read Full Paper"); the default
 * attachment disposition downloads it ("PDF").
 */
router.get(
  '/publications/:slugOrId/file',
  asyncHandler(async (req, res) => {
    const manuscript = await service.publicPublicationManuscript(req.params.slugOrId!);
    // One 404 for "no such paper", "not published yet" and "no manuscript
    // attached" alike — a paper's review status must not be inferable here.
    if (!manuscript) throw ApiError.notFound('Publication not found');

    const absolute = assertSafePath(manuscript.file.storageKey);
    await fsp.access(absolute, fs.constants.R_OK).catch(() => {
      throw ApiError.notFound('Publication not found');
    });

    await service.recordPublicationDownload(manuscript.publicationId);

    const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', manuscript.file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${manuscript.file.originalName.replace(/"/g, '')}"`,
    );
    fs.createReadStream(absolute).pipe(res);
  })
);

router.get(
  '/events',
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const data = await listPublicEvents(req.query);
    sendSuccess(res, data, 'Public events listing');
  })
);

router.get('/events/calendar', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  sendSuccess(res, await publicEventCalendar(req.query), 'Public event calendar');
}));

router.get('/events/:slugOrId/cover', asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const file = await publicEventCover(req.params.slugOrId!);
  const absolute = assertSafePath(file.storageKey);
  await fsp.access(absolute, fs.constants.R_OK).catch(() => { throw ApiError.notFound('Event cover not found'); });
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.originalName)}`);
  const stream = fs.createReadStream(absolute);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}));

router.get(
  '/events/:slugOrId',
  asyncHandler(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const event = await publicEventDetail(req.params.slugOrId!);
    sendSuccess(res, { event }, 'Public event detail');
  })
);

router.get(
  '/gallery',
  asyncHandler(async (req, res) => {
    const data = await service.gallery(req);
    sendSuccess(res, data, 'Public gallery loaded');
  })
);

router.get(
  '/product-reviews',
  asyncHandler(async (req, res) => {
    const data = await service.productReviews(req);
    sendSuccess(res, data, 'Product reviews loaded');
  })
);

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const data = await service.publicStats();
    res.setHeader('Cache-Control', 'no-cache');
    sendSuccess(res, data, 'Public platform statistics');
  })
);

export default router;
