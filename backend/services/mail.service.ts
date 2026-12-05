import { effectiveSettings } from './settings.service';
import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import { env } from '../config';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { renderAnnouncement } from '../domain/announcement-markdown';

/**
 * Mail transport.
 *
 * SMTP credentials are read from config/env.ts and never leave the server —
 * they are not returned by any endpoint and are not part of any frontend bundle.
 * The OTP itself is likewise never included in an API response; the only paths
 * out of the process are a real email or, in development, the log below.
 */

let transporter: Transporter | null = null;

function getTransport(): Transporter {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      // 465 is implicit TLS; 587 upgrades via STARTTLS.
      secure: (env.SMTP_PORT ?? 587) === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  return transporter;
}

export async function sendAnnouncementEmail(input: { to: string; subject: string; body: string; senderAsCRO: boolean; preview: boolean; unsubscribeUrl?: string; messageId: string; attachment?: MailAttachment }): Promise<boolean> {
  if (!env.mailConfigured) return false;
  const signature = input.senderAsCRO ? 'CRO Office' : 'Communications team';
  const attached = input.attachment ? '\n\nA PDF is attached to this announcement.' : '';
  const footer = input.unsubscribeUrl ? `\n\nUnsubscribe from announcement emails: ${input.unsubscribeUrl}` : '';
  const result = await sendConfiguredMail({ from: env.mailFrom, to: input.to, messageId: input.messageId,
    subject: `${input.preview ? '[SAB Preview] ' : ''}${input.subject}`,
    text: `${input.body}${attached}\n\n${signature}${footer}`,
    html: `<div style="font-family:system-ui;max-width:640px">${renderAnnouncement(input.body)}${input.attachment ? '<p>A PDF is attached to this announcement.</p>' : ''}<p>${signature}</p>${input.unsubscribeUrl ? `<p><a href="${input.unsubscribeUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">Unsubscribe from announcement emails</a></p>` : ''}</div>`,
    ...(input.attachment ? { attachments: [input.attachment] } : {}),
  });
  if (!result.accepted?.length) throw new Error('SMTP did not accept the announcement recipient');
  return true;
}

interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

/** The membership certificate (with the card) and the admission certificate travel as two files. */
export interface CertificateMail {
  membership: { pdf: Buffer; filename: string };
  admission: { pdf: Buffer; filename: string };
}

function certificateAttachments(documents: CertificateMail): MailAttachment[] {
  return [
    { filename: documents.membership.filename, content: documents.membership.pdf, contentType: 'application/pdf' },
    { filename: documents.admission.filename, content: documents.admission.pdf, contentType: 'application/pdf' },
  ];
}

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
}

/**
 * Sends mail. Three outcomes, and only one of them is silent.
 *
 *  - SMTP deliberately unset: development logs the message and continues, so
 *    local work and the seeded `@ifsmhp.local` accounts (which have no real
 *    mailbox) still function. Production treats it as misconfiguration.
 *  - Send succeeds: normal return.
 *  - SMTP set but the send FAILS: throws in every environment.
 *
 * That last case used to warn-and-return outside production, which meant a
 * transport with rejected credentials was indistinguishable from a working one
 * — the API answered "code sent" while nothing had been sent. A configured
 * transport that fails is a real error, and callers must be able to tell.
 */
async function deliver(mail: Mail, devFallbackDetail: string, failureMessage?: string): Promise<void> {
  if (!env.mailConfigured) {
    if (env.isProduction) {
      logger.error('Mail is not configured; cannot deliver message', { to: mail.to });
      throw new ApiError(500, 'Email delivery is unavailable. Please try again later.');
    }
    logger.warn(`[mail:dev] SMTP NOT CONFIGURED — nothing was delivered. ${devFallbackDetail}`);
    return;
  }

  try {
    await sendConfiguredMail({ from: env.mailFrom, ...mail });
    logger.info('Email sent', { to: mail.to, subject: mail.subject });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    logger.error('Email delivery failed', { to: mail.to, error: detail });
    throw new ApiError(
      502,
      failureMessage ?? "We couldn't send the code to that address. Check it is correct and try again.",
      failureMessage ? [] : [{ field: 'email', message: 'Delivery failed' }],
      { reason: 'delivery-failed' },
    );
  }
}

/**
 * Boot-time transport check. Never throws: a broken transport must be loud in
 * the log at startup rather than first discovered by a user waiting for a code.
 */
export async function verifyTransport(): Promise<void> {
  if (!env.mailConfigured) {
    logger.warn('[mail] SMTP is not configured — OTP codes will be logged, not emailed');
    return;
  }
  try {
    await getTransport().verify();
    logger.info('[mail] SMTP transport ready', { host: env.SMTP_HOST, user: env.SMTP_USER });
  } catch (error) {
    logger.error('[mail] SMTP transport UNUSABLE — OTP emails will fail', {
      host: env.SMTP_HOST,
      user: env.SMTP_USER,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export type OtpPurpose = 'REGISTER' | 'LOGIN';

export async function sendOtpEmail(
  email: string,
  code: string,
  purpose: OtpPurpose,
  ttlMinutes: number,
): Promise<void> {
  const action = purpose === 'REGISTER' ? 'complete your IFSMHP registration' : 'sign in to IFSMHP';
  const subject = `${code} is your IFSMHP verification code`;

  const text = [
    `Your IFSMHP verification code is ${code}.`,
    ``,
    `Enter it to ${action}. The code expires in ${ttlMinutes} minutes.`,
    ``,
    `If you did not request this code you can ignore this email — no account changes have been made.`,
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#17251A">
      <h1 style="font-size:18px;margin:0 0 16px">IFSMHP verification code</h1>
      <p style="margin:0 0 20px;color:#405046">Enter this code to ${action}.</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:0 0 20px">${code}</p>
      <p style="margin:0 0 8px;color:#405046">The code expires in ${ttlMinutes} minutes.</p>
      <p style="margin:0;color:#718078;font-size:13px">
        If you did not request this code you can ignore this email — no account changes have been made.
      </p>
    </div>
  `.trim();

  // The code appears in the dev log only; it is never sent to the client.
  await deliver({ to: email, subject, text, html }, `OTP for ${email} (${purpose}) is ${code}`);
}

/**
 * Acknowledges an approved membership.
 *
 * Throws on a failed send, like every other message: the caller records the
 * failure and offers a retry rather than leaving the member wondering. Note
 * there is no password to communicate — members sign in with an emailed code.
 */
export async function sendApprovalEmail(
  email: string,
  fullName: string,
  memberId: string,
  certificates: CertificateMail,
): Promise<void> {
  const subject = `Welcome to IFSMHP — your Member ID is ${memberId}`;
  const safeName = escapeHtml(fullName);
  const safeId = escapeHtml(memberId);

  const text = [
    `Dear ${fullName},`,
    ``,
    `Your IFSMHP membership application has been approved.`,
    ``,
    `Member ID: ${memberId}`,
    ``,
    `Two certificates are attached as separate files. The Certificate of Membership`,
    `records your name, designation, and membership number, and it includes your`,
    `membership card. The admission certificate records your registered name and`,
    `professional type.`,
    ``,
    `Your membership is now active. To sign in, go to the member portal and enter`,
    `this email address — we will send you a 6-digit code. There is no password to`,
    `remember.`,
    ``,
    `Welcome to the International Forum of Scientists and Mental Health Professionals.`,
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#17251A">
      <h1 style="font-size:18px;margin:0 0 16px">Your IFSMHP membership is approved</h1>
      <p style="margin:0 0 16px;color:#405046">Dear ${safeName}, your application has been reviewed and approved.</p>
      <div style="border:1px solid #d9e2dc;border-radius:8px;padding:16px;margin:0 0 20px">
        <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#718078">Member ID</p>
        <p style="margin:0;font-size:22px;font-weight:700;letter-spacing:1px">${safeId}</p>
      </div>
      <p style="margin:0 0 8px;color:#405046">
        Two certificates are attached to this email as separate files. The Certificate of
        Membership records your name, designation, and membership number, and it includes
        your membership card. The admission certificate records your registered name and
        professional type.
      </p>
      <p style="margin:0 0 8px;color:#405046">
        Your membership is now active. To sign in, enter this email address on the member
        portal and we will send you a 6-digit code — there is no password to remember.
      </p>
      <p style="margin:16px 0 0;color:#718078;font-size:13px">
        Welcome to the International Forum of Scientists and Mental Health Professionals.
      </p>
    </div>
  `.trim();

  await deliver({
    to: email,
    subject,
    text,
    html,
    attachments: certificateAttachments(certificates),
  }, `approval email for ${email} (${memberId})`);
}

/**
 * Tells an applicant their application was not approved, and why.
 *
 * The reason is the text the administrator chose to share. Internal review
 * notes are never included. Throws on a failed send so the caller can record
 * the failure and offer another attempt.
 */
export async function sendRejectionEmail(
  email: string,
  fullName: string,
  applicationCode: string,
  reason: string,
): Promise<void> {
  const subject = `Your IFSMHP application ${applicationCode} was not approved`;
  const safeName = escapeHtml(fullName);
  const safeCode = escapeHtml(applicationCode);
  const safeReason = escapeHtml(reason).replace(/\r\n|\r|\n/g, '<br>');

  const text = [
    `Dear ${fullName},`,
    ``,
    `Your IFSMHP membership application ${applicationCode} has been reviewed and was not approved.`,
    ``,
    `Reason:`,
    reason,
    ``,
    `No Member ID has been issued, and this application cannot be used to sign in.`,
    `If you have questions about this decision, contact IFSMHP.`,
    ``,
    `International Forum of Scientists and Mental Health Professionals`,
  ].join('\n');

  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#17251A">
      <h1 style="font-size:18px;margin:0 0 16px">Your IFSMHP application was not approved</h1>
      <p style="margin:0 0 16px;color:#405046">Dear ${safeName}, your membership application <strong>${safeCode}</strong> has been reviewed and was not approved.</p>
      <div style="border:1px solid #d9e2dc;border-radius:8px;padding:16px;margin:0 0 20px">
        <p style="margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#718078">Reason</p>
        <p style="margin:0;white-space:pre-wrap">${safeReason}</p>
      </div>
      <p style="margin:0 0 8px;color:#405046">
        No Member ID has been issued, and this application cannot be used to sign in.
        If you have questions about this decision, contact IFSMHP.
      </p>
      <p style="margin:16px 0 0;color:#718078;font-size:13px">
        International Forum of Scientists and Mental Health Professionals
      </p>
    </div>
  `.trim();

  await deliver({ to: email, subject, text, html }, `rejection email for ${email} (${applicationCode})`);
}

/** Sends the certificate on its own, for a member whose welcome message was already delivered. */
export async function sendMembershipCertificateEmail(
  email: string,
  fullName: string,
  memberId: string,
  certificates: CertificateMail,
): Promise<void> {
  const subject = `Your IFSMHP Certificate of Membership — ${memberId}`;
  const safeName = escapeHtml(fullName);
  const safeId = escapeHtml(memberId);
  const text = [
    `Dear ${fullName},`,
    ``,
    `Your Certificate of Membership is attached.`,
    ``,
    `Member ID: ${memberId}`,
    ``,
    `Two certificates are attached as separate files. The Certificate of Membership`,
    `records your name and designation. The membership card on that page carries`,
    `your photograph, name, and membership number. The admission certificate records`,
    `your registered name and professional type.`,
    ``,
    `International Forum for Scientists and Mental Health Professionals.`,
  ].join('\n');
  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#17251A">
      <h1 style="font-size:18px;margin:0 0 16px">Your Certificate of Membership</h1>
      <p style="margin:0 0 16px;color:#405046">Dear ${safeName}, your membership certificate is attached.</p>
      <div style="border:1px solid #d9e2dc;border-radius:8px;padding:16px;margin:0 0 20px">
        <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#718078">Member ID</p>
        <p style="margin:0;font-size:22px;font-weight:700;letter-spacing:1px">${safeId}</p>
      </div>
      <p style="margin:0;color:#405046">Two certificates are attached as separate files. The Certificate of Membership records your name and designation. The membership card on that page carries your photograph, name, and membership number. The admission certificate records your registered name and professional type.</p>
    </div>
  `.trim();
  await deliver({
    to: email,
    subject,
    text,
    html,
    attachments: certificateAttachments(certificates),
  }, `membership certificate for ${email} (${memberId})`);
}

export async function sendEventEmail(email: string, event: { title: string; date: Date | null; timeStart: string; timeEnd: string; timezone: string; location: string; cancellationReason: string | null }, cancelled: boolean): Promise<boolean> {
  if (!env.mailConfigured) return false;
  const subject = `${cancelled ? 'Event cancelled' : 'Event reminder'}: ${event.title}`;
  const text = [subject, `${event.date?.toISOString().slice(0, 10) ?? ''} ${event.timeStart} - ${event.timeEnd} (${event.timezone})`, event.location, cancelled ? event.cancellationReason || 'Please contact the organizer for further details.' : 'We look forward to seeing you.'].join('\n\n');
  const escaped = text.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
  await sendConfiguredMail({ from: env.mailFrom, to: email, subject, text, html: `<div style="white-space:pre-wrap;font-family:system-ui">${escaped}</div>` });
  return true;
}

export interface AwardNomineeNotice {
  nomineeName: string;
  awardName: string;
  divisionLabel: string;
  reference: string;
}

const NOMINEE_NOTICE_SIGN_OFF_LINES = [
  'Best Regards,',
  'Prof. Suresh Sathyanarayanan',
  'Chief Research Officer',
  'IFSMHP',
] as const;

/** Award title as it should read in the nominee letter, for example "Dr. Amartya Sen Award – Young: Rising Achievers (Emerging Contribution)". */
export function nomineeAwardTitle(awardName: string, divisionLabel: string): string {
  const division = divisionLabel.replace(' — ', ': ').trim();
  return division ? `${awardName} – ${division}` : awardName;
}

/** Congratulatory nomination letter. It does not confirm membership or attach certificates. */
export function awardNomineeNoticeContent(input: AwardNomineeNotice): { subject: string; text: string; html: string } {
  const award = nomineeAwardTitle(input.awardName, input.divisionLabel);
  const paragraphs = [
    `Dear ${input.nomineeName},`,
    'Greetings from the International Forum for Scientists and Mental Health Professionals (IFSMHP)!',
    `We are pleased to inform you that you have been nominated for the ${award} under the 2nd International IFSMHP Awards 2026.`,
    'This nomination recognizes your contributions, achievements, and emerging potential in your respective field. We sincerely appreciate your dedication and accomplishments. We are honoured to have you as one of the distinguished nominees for this prestigious international recognition.',
    'Further details regarding the awards ceremony and related formalities will be communicated to you shortly.',
    'Congratulations on your nomination!',
  ];
  const text = [...paragraphs, NOMINEE_NOTICE_SIGN_OFF_LINES.join('\n')].join('\n\n');
  const html = [
    '<div style="font-family:Georgia,serif;max-width:640px;margin:0 auto;padding:24px;color:#17251A;line-height:1.5">',
    ...paragraphs.map((paragraph) => `<p style="margin:0 0 16px">${escapeHtml(paragraph)}</p>`),
    `<p style="margin:0">${NOMINEE_NOTICE_SIGN_OFF_LINES.map((line) => escapeHtml(line)).join('<br>')}</p>`,
    '</div>',
  ].join('\n');
  return { subject: `Congratulations on your nomination for the ${input.awardName}`, text, html };
}

/** Emails the nominee from the nomination dialog. Throws when a configured transport fails. */
export async function sendAwardNomineeNotice(input: AwardNomineeNotice & { to: string }): Promise<void> {
  const { to, ...notice } = input;
  const content = awardNomineeNoticeContent(notice);
  await deliver(
    { to, ...content },
    `award nomination notice ${input.reference}`,
    'The nomination notice could not be sent. Try again.',
  );
}

/** Tells the nominator the submission was saved. Does not repeat the nomination text. */
export async function sendAwardNominationAcknowledgement(to: string, reference: string): Promise<boolean> {
  if (!env.mailConfigured) return false;
  const text = [
    'Your nomination for the 2nd International IFSMHP Awards 2026 has been received.',
    `Reference: ${reference}`,
    'Nomination does not guarantee selection. It is subject to independent review and verification by IFSMHP.',
    'This message is not a membership confirmation.',
  ].join('\n\n');
  try {
    const result = await sendConfiguredMail({
      from: env.mailFrom,
      to,
      subject: 'Your IFSMHP award nomination has been received',
      text,
      html: `<div style="font-family:system-ui;max-width:640px;white-space:pre-wrap">${text.replace(/[&<>]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[character] ?? character))}</div>`,
    });
    return Boolean(result.accepted?.length);
  } catch {
    logger.error('Award nomination acknowledgement could not be sent');
    return false;
  }
}

/** Operational notices contain a link, never private message or inquiry text. */
export async function sendAdminNotificationEmail(input: { to: string; title: string; link: string; key: string }): Promise<boolean> {
  if (!env.mailConfigured) return false;
  const origin = (env.ANNOUNCEMENT_WEB_URL ?? env.allowedOrigins[0]!).replace(/\/$/, '');
  const result = await sendConfiguredMail({ from: env.mailFrom, to: input.to, subject: input.title, text: `${input.title}\n\nReview this update: ${origin}${input.link}\n\nManage email preferences in your administrator profile.`, messageId: `<admin-notice-${input.key}@ifsmhp.local>` });
  if (!result.accepted?.length) throw new Error('SMTP did not accept the recipient');
  return true;
}

/** Apply current non-secret identity at delivery time, including worker retries. */
export async function sendConfiguredMail(mail: SendMailOptions) {
  const { communications: c } = await effectiveSettings();
  const address = env.mailFrom.match(/<([^<>]+)>\s*$/)?.[1] ?? env.mailFrom;
  const escape = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return getTransport().sendMail({ ...mail, from: c.senderName ? { name: c.senderName, address } : env.mailFrom,
    ...(c.replyTo ? { replyTo: c.replyTo } : {}),
    ...(c.signature && typeof mail.text === 'string' ? { text: `${mail.text}\n\n${c.signature}` } : {}),
    ...(c.signature && typeof mail.html === 'string' ? { html: `${mail.html}<p style="white-space:pre-wrap">${escape(c.signature)}</p>` } : {}),
  });
}
