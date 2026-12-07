# Member registration fields

The registration form sends First Name, Last Name, and Communication Address through the existing OTP flow. Permanent Address and Education & Qualifications are not collected. Research interests are one or two commemorative-award labels from the nomination form. Professional Type remains free text so the updated choices remain compatible. Document kinds remain `CV` and `CREDENTIAL`. The CV upload is labelled CV, not Profile. It accepts a PDF, DOC, or DOCX, and also a JPG, PNG, or WebP so a school student can upload a school ID card or bonafide certificate. The form says that information can be used for insurance purposes.

The member photograph (`PHOTO`) is entered beside Type of Professional Organization, in the file input `registration-photo`, with an example head-and-shoulders picture beside the control. CV and credentials stay in the Document Upload row. The photograph still uses the same upload, removal, and document claim as those files.

`Student`, `School Student`, `STEM Student (joining college)`, and `Award Nominee` are not charged an application fee, and CV is not mandatory for them even when the membership policy requires a profile document. `Award Nominee` is not on the public registration form. `Student` may leave the photograph and the credentials file empty; both stay optional on the form and are not required for approval. `School Student` and `STEM Student (joining college)` still upload a photograph. `School Student` also skips organization, the communication address, credentials, education, the credentials upload, and referral requirements. That applicant still sends name, email, phone, one or two commemorative-award research interests, the photograph, and agreement to the terms. The API stores `School` and `School student.` when those omitted background fields arrive blank. Other professional types keep the full form, including a required photograph, and CV stays mandatory when `requireProfile` is on.

An administrator imports many `Student` applications from All Members. The Import students button sits immediately before Import nominations. `GET /api/v1/admin/students/import-template` downloads the workbook. `POST /api/v1/admin/students/import` accepts one `.xlsx` of at most 1 MB and 200 rows. Both require an administrator session. The header must be `first_name`, `last_name`, `email`, `phone`, `professional_type`, `organization`, `photo_path`, `address`, `credentials`, `research_interests`, `award_1`, `award_2`, `document_path`, `terms_accepted`, in that order. `last_name` and `phone` may be blank. A blank last name stores the member under the first name alone, and a blank phone is stored as no phone. A phone that is filled in must be 7 to 40 characters. `professional_type` must be `Student`. `award_1` and `award_2` are commemorative-award labels, and at least one is required. `photo_path`, `document_path`, and `research_interests` are accepted and ignored. `terms_accepted` must be yes. Each accepted row becomes a pending application. The import does not sign the browser in, and it does not attach a photograph or a credential file.

An administrator can also import the award-nomination Excel export from All Members with Import nominations. `POST /api/v1/admin/members/import-award-nominees` accepts that `.xlsx` (at most 2 MB and 500 rows) and requires an administrator session. The first row must be the nomination export columns, in that order. Each new nominee email becomes one pending `Award Nominee` application. No registration fee, photograph, credential file, or referral is required, and the application can be approved from the members list. A repeated email in the workbook or an email that already has an account is reported on that row and is not created again. The nomination rows themselves are left unchanged. The public registration form rejects `Award Nominee`.

## API and persistence

`POST /api/v1/auth/otp/request` with `purpose: "REGISTER"` retains the existing `fullName` and document claims. It additionally accepts:

| Field | Validation/storage |
|---|---|
| `firstName`, `lastName` | Optional as a pair; trimmed strings of 1–59 characters each. Their joined value must match the trimmed `fullName`. Stored as nullable columns on `User`. |
| `communicationAddress`, `permanentAddress` | Optional, nullable strings; trim leading/trailing whitespace, preserve internal line breaks, normalize blank to null, and require 5–1,000 characters when nonblank. Stored as nullable text on `MemberProfile`. |

The current form requires both split names and the communication address. It does not collect a permanent address. Older API requests and outstanding OTP drafts may omit all four fields. Existing full names are never split or rewritten. New fields stay in the OTP JSON draft through resends; user, profile, application and claimed documents are created using the existing transaction after verification. Validation returns field-specific 422 errors. New names and addresses are not editable through role, authentication or public endpoints.

Session responses add nullable first/last names. `GET /members/me/profile` and `GET /admin/members/:id` return all four fields. Member and admin private detail pages show `Not provided` for missing values. Public/community DTOs do not include postal addresses; session DTOs omit them too.

`PATCH /members/me/profile` accepts the two addresses alongside existing editable fields. Omission preserves a field, null/blank clears it, and nonblank values follow registration validation. Names remain read-only. The existing ten-digit phone rule still applies to every profile save, including when only addresses change; registration's existing phone rule is unchanged. Profile updates and audits commit atomically. Audits record changed field names, without address contents.

## Deployment

Back up the database first. From the repository root:

```sh
npm --prefix backend run db:deploy
npm --prefix backend run db:generate
npm --prefix backend run build
npm --prefix frontend run build
```

Restart the API using the existing process manager. If already in `backend/`, omit `--prefix backend`. The additive `20261003000000_registration_fields` migration adds nullable columns only. Never reset or seed an existing application database. Deploy the migration before starting code that reads these columns. Previously entered addresses that were never sent by the old form cannot be recovered automatically.

## Verification

Use a disposable migrated MySQL database and temporary `UPLOAD_STORAGE_PATH`, with SMTP disabled. Focused tests:

```sh
npm --prefix backend test -- tests/registration-documents.test.ts tests/otp.test.ts tests/auth-account-state.test.ts tests/membership-queue.test.ts
npm --prefix backend run test:registration:browser
npm --prefix backend run test:member-phone:browser
```

The membership queue suite requires an ADMIN fixture in the test database. Browser tests require `DATABASE_URL` to name an isolated `_test` database, built backend code and a running test API/frontend. The registration browser defaults to API port 5007 and frontend port 5179; override `REGISTRATION_API_URL`, `REGISTRATION_WEB_URL`, `REGISTRATION_SCREENSHOT_DIR`, and `CHROME_PATH` as needed. Its OTP mailbox fixture changes only the isolated OTP code hash, retaining the real submitted draft; external emails are unnecessary. Fixtures are removed afterward.

On 2026-10-03, 100 focused integration tests and nine browser scenario groups passed (two registration/address scenarios plus seven existing phone scenarios). Coverage includes real document uploads, field validation, OTP reload/resend, successful registration, admin review/approval, member access, Unicode/boundaries, legacy inputs, clearing/partial updates, failed-save recovery, audit rollback, address privacy, and desktop/mobile layouts. Prisma validation/generation, backend/frontend typechecks, builds and lint passed, with the existing two Messages hook warnings and frontend bundle-size warning.

Migration preservation was verified in the disposable database and after deployment to the configured local application database: all existing fields in its nine users and eight member profiles remained identical, with all four new fields null. A restricted-permission full SQL backup and profile snapshot were saved under `/private/tmp/ifsmhp-registration-backup-2026-10-03T06-27-04-107Z` before deployment.

The existing local `tsx watch` API was reloaded after migration; `/api/v1/health` on its configured port 5001 returned HTTP 200. Temporary browser/API test services were stopped after verification.

## Configurable membership requirements

See [Membership settings](membership-settings.md) for the application fee, Razorpay Checkout, the bank UPI ID and QR code, configurable documents, references, immutable registration-policy snapshots, and the applicant status page. Historical applications and outstanding OTP drafts keep their original requirements.
