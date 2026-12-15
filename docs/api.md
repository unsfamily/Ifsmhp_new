# IFSMHP API Reference

Base path: `/api/v1`

Every endpoint returns the shared envelope:

```json
{ "success": true, "data": {}, "message": "Operation completed successfully" }
```

Failures return:

```json
{ "success": false, "message": "Useful error message", "errors": [], "requestId": "uuid" }
```

List endpoints use `?page=1&limit=20` and return `items` plus `pagination`.

## Authentication

Access tokens are short-lived JWTs returned in the response body. Refresh tokens are random values stored as hashed `Session` rows and sent as an httpOnly cookie.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/auth/otp/request` | Validate a registration draft or request a login code |
| `POST` | `/auth/otp/resend` | Resend a code using the stored draft |
| `POST` | `/auth/otp/verify` | Verify the code, create the applicant on registration, and issue a session |
| `POST` | `/auth/login` | Verify password, create session, set refresh cookie |
| `POST` | `/auth/logout` | Revoke current refresh session and clear cookie |
| `POST` | `/auth/refresh` | Rotate refresh token and return a new access token |
| `GET` | `/auth/me` | Return current user/profile |
| `POST` | `/auth/forgot-password` | Create a hashed reset token record |
| `POST` | `/auth/reset-password` | Consume reset token and update password hash |

Registration requests retain `fullName` and accept optional `firstName` and `lastName` together (trimmed, 1–59 characters each, matching the combined full name). Optional `communicationAddress` and `permanentAddress` accept null/blank as null, or trimmed text of 5–1,000 characters. The current form requires both names and the communication address. It does not send a permanent address or education. `researchInterests` is an array of one or two exact commemorative-award labels. Older requests and OTP drafts may omit the address fields. Session responses add nullable split names; private member profile and admin member detail responses also include both nullable addresses. See [registration fields](member-registration-fields.md).

## Public

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/public/stats` | Published platform counters, plus `composition`: the approved-directory total and a count for each professional type. Names and contact details are omitted. `Cache-Control` is `no-cache`. |
| `GET` | `/public/publications` | Published publications with `q`, `category`, and `researchType` filters |
| `GET` | `/public/publications/:slugOrId` | Published publication detail and view tracking |
| `GET` | `/public/product-reviews` | Product reviews with pagination/filtering |
| `GET` | `/public/events` | Public published/past events |
| `GET` | `/public/events/:slugOrId` | Event detail |
| `GET` | `/public/gallery` | Public gallery albums, banners, and items |
| `POST` | `/contact` | Create a contact inquiry |
| `GET` | `/public/membership-policy` | Public fee, Razorpay availability, and UPI QR details. See [membership settings](membership-settings.md). |
| `GET` | `/public/members` | Approved-member directory. The API keeps one in-memory snapshot and discards it when an administrator approves a member, so the next request includes that member. Both shapes include `refreshedAt` and `refreshIntervalSeconds` (1800, kept so an older page does not poll in a tight loop). With no `q`, or with `page` or `limit`, returns paginated `{ items, pagination }` (`memberId`, `name`, `designation`, plus professional type, institution, and country). `page` defaults to 1 and `limit` defaults to 100 (maximum 100). A `q` of at least 2 characters filters that snapshot by name or member ID. A bare `q` with no `page` or `limit` confirms a match as `{ query, listed, truncated, items }` (at most 20). Pending applications and private contact fields are omitted. `Cache-Control` is `no-cache`. |
| `GET` | `/public/awards/:slug/nomination-availability` | Seat counts for the ceremony. See [award nominations](award-nominations.md). |
| `POST` | `/public/awards/:slug/nominations` | Submit one nomination. Returns `403` when public nominations are closed. A full award and recognition division is rejected. See [award nominations](award-nominations.md). |
| `POST` | `/public/razorpay/webhook` | Razorpay `payment.captured` / `order.paid` webhook. Requires the raw body and a valid signature. |

## Member

All member routes require an active `MEMBER` session. Admins may pass member route checks for operational escalation.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/members/me/dashboard` | Member dashboard aggregate |
| `GET` | `/members/me/profile` | Current member profile |
| `PATCH` | `/members/me/profile` | Update phone, addresses, website URL, Scholar URL, or ORCID; returns the updated profile |
| `GET` | `/members/me/projects` | Owned projects |
| `POST` | `/members/me/projects` | Create draft/submitted project |
| `PATCH` | `/members/me/projects/:projectId` | Edit an owned draft/submitted project, or submit an owned draft |
| `GET` | `/members/me/projects/:projectId` | Owned project detail |
| `GET` | `/members/me/support` | Owned support requests |
| `POST` | `/members/me/support` | Create support request |
| `GET` | `/members/me/publications` | Member manuscripts/publications, with `status`, `category` and `q` filters plus unfiltered `stats` |
| `POST` | `/members/me/publications` | Submit a manuscript for review (goes straight to `SUBMITTED`) |
| `GET` | `/members/me/conversations` | Participating conversations |
| `POST` | `/members/me/conversations/:id/messages` | Add a message |
| `GET` | `/members/me/documents` | Attachments visible to the member |
| `GET` | `/members/me/community` | Member directory, groups, and threads |

Member profile updates accept only the editable fields `phone`, `communicationAddress`, `permanentAddress`, `websiteUrl`, `scholarUrl`, and `orcid`, with at least one field provided. `phone`, when supplied, must be a JSON string containing exactly ten ASCII digits (`0–9`), e.g. `"0123456789"`; leading zeros are preserved. Null, empty, whitespace, punctuation, country prefixes, Unicode numerals, and numeric JSON values return `422` with a `phone` field error: “Enter exactly 10 digits, without spaces or a country code.” No trimming or normalization is applied to phone numbers. If phone is omitted, the current stored phone must meet the same rule before any profile changes can be saved. Existing invalid or missing numbers remain readable and unchanged until explicitly corrected; no backfill is performed. Addresses use the registration address validation: omitted fields remain unchanged, while null or blank clears the address. Names remain read-only. Other editable fields retain their existing optional/clearing behavior. Profile changes and their audit event commit together; invalid requests change neither. This rule is specific to Member Edit Profile, not registration or administrator contact information.

### Project timelines

Project creation requires `fromDate` and `toDate` as complete ASCII `YYYY-MM-DD` calendar-date strings, including when `submit` is `false`. Supported years are `0001`–`9999`. Both dates must exist in the Gregorian calendar and `toDate >= fromDate`; same-day, past, and future ranges are accepted. Null, numeric values, zero/year zero, whitespace, incomplete dates, timestamps, impossible dates, and reversed ranges return `422` with field errors on `fromDate` or `toDate`.

Example date fields: `{ "fromDate": "2024-02-29", "toDate": "2024-03-01" }`. Existing project creation fields and response envelopes remain unchanged. Free-text `timeline` is no longer accepted in mutation payloads; deploy the frontend and API together.

For project PATCH requests, omitting both date fields preserves the current timeline. Supplying either requires both and a valid range. Unrelated edits to legacy projects remain allowed, but promoting a draft requires a valid effective range inside the update transaction. Invalid requests must not change project fields, support selections, submission history, or audit records.

The existing `Project.timeline` column stores new ranges as `YYYY-MM-DD / YYYY-MM-DD`, without timezone conversion. Member project detail retains its readable `timeline` and adds `fromDate: string | null` and `toDate: string | null`. These are derived only from a valid canonical range; arbitrary historical text is returned unchanged with both derived fields null. No migration, backfill, or inferred dates are used. See [implementation and verification](project-timeline-validation.md).

## Admin

All admin routes require an active `ADMIN` session.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/admin/stats` | CRO dashboard counters |
| `GET` | `/admin/members` | Members/applications queue |
| `GET` | `/admin/members/:id` | Application detail |
| `PATCH` | `/admin/members/:id` | Correct an open or rejected application: names, professional title and type, institution, country, phone, and addresses. Email is unchanged. `409` once the application is approved |
| `POST` | `/admin/members/:id/approve` | Transactionally approve a pending, in-review, or rejected application and issue `IFSMHP-NNNNNN`. Optional `approveWithoutPayment: true` leaves an unpaid application fee unpaid. Optional `approveRetiredType: true` approves a profile still stored as Others. The follow-up email attaches the membership certificate |
| `POST` | `/admin/members/:id/reject` | Reject with a reason of at least 10 characters. After the decision is committed, emails that reason to the applicant (name, application code, reason only—no review notes or Member ID); the message states the application was not approved and cannot sign in. Mail failure does not undo the rejection. Response includes `emailSent` and optional `emailError` |
| `POST` | `/admin/members/:id/rejection-email` | Send the stored rejection reason for an application already `REJECTED` when `rejectionEmailSentAt` is null (legacy rejections and retry after a failed send). `422` if the reason is missing or shorter than 10 characters; `409` if not rejected or a notice was already sent successfully. Response includes `emailSent` and optional `emailError` |
| `POST` | `/admin/members/:id/resend-approval-email` | Retry the approval email only when no acknowledgement has been sent |
| `POST` | `/admin/members/:id/certificate-email` | Email the certificate alone to one approved member |
| `GET` | `/admin/projects` | Project review queue |
| `GET` | `/admin/projects/:id` | Project detail |
| `POST` | `/admin/projects/:id/approve` | Approve project |
| `POST` | `/admin/projects/:id/reject` | Reject project |
| `PATCH` | `/admin/projects/:id/status` | Legal project status transition |
| `GET` | `/admin/publications` | Publication queue |
| `GET` | `/admin/publications/:id` | Publication detail |
| `POST` | `/admin/publications/:id/approve` | Approve internally |
| `POST` | `/admin/publications/:id/reject` | Reject manuscript |
| `POST` | `/admin/publications/:id/publish` | Publish publicly and create slug if needed |
| `POST` | `/admin/publications/:id/unpublish` | Return to approved internal state |
| `GET` | `/admin/support` | Support queue |
| `POST` | `/admin/support/:id/approve` | Approve support request |
| `POST` | `/admin/support/:id/reject` | Reject support request |
| `POST` | `/admin/support/:id/complete` | Complete support request |
| `GET` | `/admin/conversations` | All conversations |
| `GET` | `/admin/conversations/:id` | Conversation detail |
| `POST` | `/admin/conversations/:id/messages` | CRO reply |
| `GET` | `/admin/events` | Admin event list |
| `POST` | `/admin/events` | Create event |
| `PATCH` | `/admin/events/:id` | Update event |
| `GET` | `/admin/inquiries` | Contact inquiry queue |
| `POST` | `/admin/inquiries/:id/reply` | Add inquiry reply and mark responded |
| `POST` | `/admin/inquiries/:id/close` | Close inquiry |
| `POST` | `/admin/inquiries/:id/spam` | Mark inquiry as spam |
| `GET` | `/admin/announcements` | Announcement list |
| `POST` | `/admin/announcements` | Create draft/scheduled/sent announcement |
| `POST` | `/admin/announcements/attachments` | Upload one private PDF (10 MB) for a draft |
| `GET` | `/admin/announcements/:id/attachment` | Download that announcement's PDF |
| `GET` | `/members/me/announcements/:id/attachment` | Download a delivered announcement PDF the member can already read |
| `GET` | `/admin/gallery` | Admin gallery view |
| `GET` | `/admin/audit-log` | Persisted audit timeline with combined search/classification/date filters, deterministic sorting and pagination |
| `GET` | `/admin/audit-log/summary` | Database counts for administrator activity (24h), warnings/danger (7d), and indefinite retention |
| `GET` | `/admin/audit-log/options` | Registered and historical actor/module/action/severity classifications |
| `GET` | `/admin/audit-log/export` | Authenticated CSV containing all matching records; separately audited as access granted |
| `GET` | `/admin/reports` | Report definitions |
| `GET` | `/admin/settings` | Platform settings |
| `GET` | `/admin/award-nominations` | Saved ceremony nominations for an administrator. See [award nominations](award-nominations.md). |
| `GET` | `/admin/award-nominations/:id` | One saved nomination, including whether the nominee notice has been sent |
| `POST` | `/admin/award-nominations/:id/nominee-email` | Email the nominee a nomination notice. Refused after one successful send. See [award nominations](award-nominations.md). |
| `DELETE` | `/admin/award-nominations/:id` | Remove one nomination and free its award seat |
| `POST` | `/admin/members/import-award-nominees` | Import the award-nomination Excel export as pending, fee-free membership applications. Nominations are not changed. See [award nominations](award-nominations.md). |

## Files

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/files/upload` | Authenticated upload with size, MIME, and magic-byte checks |
| `GET` | `/files/:id/download` | Authorized streaming download |

Files are never served statically. `GET /files/:id/download` accepts optional `attachmentId` (the message attachment ID, distinct from the file ID) and `action=preview|download` (default `download`). Invalid/duplicate/unknown query values return field-level 422 errors. Authentication is required. Chat access requires an active account and a stored session: administrators retain CRO review access, and members must participate in a non-internal message's conversation. Explicit attachment context is checked before every generic grant; neither uploader ownership nor a PUBLIC flag bypasses chat authorization. Independently authorized credential/project/publication access remains available without a conflicting chat context; uploaders can retrieve unattached uploads. Gallery, avatar and Community restrictions still apply.

Successful responses stream the original bytes with safe original-filename Content-Disposition, verified MIME type, Content-Length, `Cache-Control: private, no-store`, and `X-Content-Type-Options: nosniff`. Missing, deleted, unreadable, empty, size-mismatched or unsafe-path files return a safe 404 JSON envelope before streaming. Authentication failures return 401; forbidden attachment contexts return 404. After streaming starts, a read failure terminates the response, making the incomplete transfer fail. Access audits record ACCESS_GRANTED after authorization and opening; contextual opening receipts describe server delivery, not completion of a save on the user's device.

The frontend uses bearer-authenticated blob requests with a 120-second timeout; credentials never appear in download URLs. See [CRO attachment behavior and verification](chat-attachment-downloads.md).

## Gallery management

Collection/photo CRUD, uploads, publication controls, ordering and image routes are documented in [Media Gallery Management](gallery-management.md). Existing gallery listing routes retain their response shapes.


## Community member status recovery

`GET /admin/community/members` and `GET /admin/community/members/:id` add `availableStatusActions`, calculated from current membership status and reviewer authorization. Member-facing lists do not include administrative actions.

`PATCH /admin/community/members/:id/status` retains its success envelope and now requires `{ status, expectedStatus, reason? }`. Both statuses use the existing membership enum. Reasons are required for Block, Suspend and Reject, optional for restoration/approval, trimmed, and limited to 2,000 characters. Omitted or blank restoration reasons clear the current restriction note.

| Starting status | Action → destination |
| --- | --- |
| ACTIVE | BLOCK → BLOCKED; SUSPEND → SUSPENDED |
| BLOCKED | UNBLOCK → ACTIVE |
| SUSPENDED | UNSUSPEND → ACTIVE |
| PENDING | APPROVE → ACTIVE; REJECT → REJECTED |
| REJECTED | No directory status action |

For example, Unblock sends `{ "status": "ACTIVE", "expectedStatus": "BLOCKED" }`. The API returns 409 for stale starting states, duplicate completed requests or unsupported transitions, and field-level 422 errors for malformed input. Authorization and protected-target rules remain enforced. Status and its audit entry commit in one transaction; failed requests do not partially persist. Restoration retains role/join date and affects only that community membership. Report enforcement retains its separate escalation rules and report lifecycle.

Release frontend/API together because `expectedStatus` is required. No migration or historical rewrite is needed. See [implementation and verification](community-member-status.md).

## Routed Community reports and moderation

These endpoints are separate from the legacy `/members/me/community` discussion APIs. All paths below use `/api/v1`; authenticated administrators and assigned community moderators can review reports, while submission requires active community access.

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/community/messages/:id/report` | Message, reply, and attachment report; `submissionId` UUID, `reason`, optional `notes` |
| POST | `/community/members/:id/report` | Member report; same fields plus `communityId` |
| GET | `/admin/community/reports` | Paginated reports; `search`, `status`, `communityId`, `dateFrom`, `page`, `limit` |
| GET | `/admin/community/reports/:id` | Current content, original evidence, revision, target version, eligible actions, and history |
| PATCH | `/admin/community/reports/:id` | `status`, optional `resolutionNotes` (required for closure), and decision preconditions |
| POST | `/admin/community/reports/:id/actions` | `action`, required `notes`, and decision preconditions |
| GET | `/admin/community/reports/:id/evidence/:attachmentId` | Reviewer-only retained attachment download; authorization is checked on every request |

Submission returns `{ reportId, status, created, duplicate }`. Reusing an identical submission UUID returns the original receipt; another UUID for the same active reporter/target returns a duplicate receipt. Decision preconditions are `operationId` UUID, `expectedRevision` integer, and `expectedTargetVersion` from the reviewed report. Exact operation retries do not repeat effects; stale versions or conflicting ID reuse return 409, and missing/invalid fields return 422.

Enforcement starts review without closing. Resolve/Dismiss explicitly close; `REOPEN_REPORT` explicitly reopens and clears resolution notes. Legacy reports have null original evidence. See [Community workflow](community-workflow.md#reporting-and-moderation) for eligibility, evidence retention/access, request examples, migration, coordinated deployment, and verification results.

Audit event fields, privacy rules, route coverage, query semantics, migration and verification: [Dynamic Admin Audit Log](audit-log.md).

## Administrator Profile & Preferences

See [the profile contract and rollout guide](admin-profile.md) for `/admin/profile` profile/preferences, avatar, password, session, and overview endpoints. These endpoints require a real stored active-administrator session, never accept arbitrary account IDs, and never use mock fallback. Work Email/designation are profile information; login email and authorization role remain read-only. Profile mutations require `expectedRevision`.

Audit listing and CSV export additionally support the exact `actorId` query parameter used by personal activity links.

### Administration Settings

`GET /admin/settings` now returns `{ values, defaults, sections, deployment }` rather than raw setting rows. `PATCH /admin/settings/:section` accepts `{ expectedRevision, values }` and atomically saves changed supported keys with an audit event. Both require an active administrator with a real stored session. Stale revisions return 409; invalid or unsupported fields return 422. `GET /public/settings` returns only the public branding, contact, formatting, notice and privacy-contact allowlist. See [Administration Settings](administration-settings.md) for the registry, defaults, unavailable capabilities, migration/initialization steps and verification results.

### Authentication recovery for Community clients

Concurrent protected-request 401 responses share one refresh operation. Successful renewal retries each request once; a repeated 401 or definitive refresh rejection clears authentication. Transient refresh errors remain retryable and do not fabricate success or sign the user out. Refresh-cookie rotation rechecks revocation, expiration, account eligibility, and the original cookie hash atomically. Stale/reused cookies receive 401 without a new cookie. Session changes invalidate earlier requests and reload verified account identity. See [Community session recovery](community-session-recovery.md) for validation and rollout details.

## Member profile images

`GET /api/v1/members/me/profile` includes `avatarFileId` (nullable) and
`avatarPolicy: { maxBytes, mimeTypes, extensions }`. Existing members have no
image until they upload one. The profile image is independent of profile-detail
validation, including phone numbers.

| Method | Endpoint | Request / response |
| --- | --- | --- |
| POST | `/api/v1/members/me/profile/avatar` | Multipart with exactly one `file`, no text fields or query parameters. Success: `{ success: true, data: { avatarFileId }, message }`. |
| GET | `/api/v1/members/me/profile/avatar` | Current image bytes, `Content-Type: image/webp`, `Cache-Control: private, no-store`, and `X-Content-Type-Options: nosniff`. |

Both endpoints require an active MEMBER account and a persisted, verified bearer
session. Development role headers do not authorize image requests. Ownership is
always derived from the session; administrators use `/admin/profile/avatar`.
Generic `/files/:id/download` access also restricts avatars to their current owner,
including when the requester is an administrator. Superseded images are unavailable.

Accept JPEG (`.jpg`, `.jpeg`), PNG, and WebP up to and including the policy's byte
limit (default 5 × 1024 × 1024). Extension, declared MIME type, detected content,
and decoding must agree. Empty, malformed, animated, and unsupported images are
rejected. Images are orientation-corrected, resized inside 1024 × 1024 without
upscaling, and re-encoded as WebP with metadata removed. Files remain private in
the existing upload storage.

Errors use the standard failure envelope: 401 for invalid/unverified sessions or
inactive accounts, 403 for non-member roles, 404 for missing profiles/images,
and 422 for invalid files or multipart/query fields. Database failures preserve
the previous image and remove uncommitted files. Replacements serialize per
owner; the last committed upload becomes current. A successful change emits
`UserProfileUpdated` with `changedFields: ["avatarFileId"]`.

The frontend validates files before preview, uploads only on Save Image, and
loads the saved image using an authenticated blob request. Cancel leaves the
saved image untouched. Refresh and subsequent sign-ins reload the persisted image.
