import { apiClient } from './client';
import type { ProjectStatusLabel, SupportKindLabel, UploadedFile } from './member';
import type { ConversationDetail, ConversationsResult, MessageExtras } from './messaging';
import type {
  PublicationBase,
  PublicationFile,
  PublicationStatusLabel,
  PublicationStatusValue,
} from './publications';

export type { ProjectStatusLabel, SupportKindLabel };
export type { PublicationStatusLabel, PublicationStatusValue, PublicationFile };
export type * from './messaging';

interface Envelope<T> {
  success: true;
  data: T;
}

export type ApplicationStatusLabel = 'Pending' | 'Under Review' | 'Approved' | 'Rejected';
/** The account lifecycle — distinct from the application status above. */
export type AccountStatusLabel = 'Pending' | 'Active' | 'Rejected' | 'Suspended' | 'Deactivated';
export type ApplicationPriority = 'Standard' | 'High' | 'Urgent';

export type StudentImportRow =
  | { row: number; email: string; status: 'created'; applicationCode: string }
  | { row: number; email: string; status: 'failed'; message: string };

/** One row of the membership queue, as returned by `GET /admin/members`. */
export interface AdminMemberRow {
  /** Application id when one exists, else the user id. Accepted by every /members/:id action. */
  id: string;
  userId: string;
  name: string;
  email: string;
  memberId: string | null;
  professionalType: string;
  professionalTitle: string | null;
  institution: string;
  country: string;
  registrationDate: string;
  submittedAt: string | null;
  /** Application status — what the review queue filters on. */
  status: ApplicationStatusLabel;
  /** Account status — what the members directory filters on. */
  accountStatus: AccountStatusLabel;
  approvedAt: string | null;
  approvalEmailSentAt: string | null;
  approvalEmailError: string | null;
  rejectionEmailSentAt: string | null;
  rejectionEmailError: string | null;
  priority: ApplicationPriority;
  applicationId?: string;
  /** Days the application has been waiting, computed server-side. */
  slaDays: number;
  stageSlaDays: number | null; stageSlaTarget: number; stageSlaBreached: boolean;
  highestDegree: string | null;
  /** True when membership approval is blocked until the application fee is paid or waived. */
  applicationFeeOutstanding?: boolean;
}

export interface EmailDeliveryResult {
  emailSent: boolean;
  emailError?: string;
}

export interface RejectResult extends EmailDeliveryResult {
  status: string;
  reason: string | null;
}

export interface ApproveResult {
  issued: boolean;
  memberId: string;
  /** False when the member was approved but could not be notified. */
  emailSent: boolean;
  emailError?: string;
}

export interface AdminMembersResult {
  items: AdminMemberRow[];
  pagination: { page: number; limit: number; total: number; pages: number };
  /** Whole-queue totals, so the summary tiles do not describe only the current page. */
  counts: { pending: number; underReview: number; urgent: number; approvedToday: number; inQueue: number };
  /** Account-lifecycle totals across the whole directory. */
  accountCounts: {
    total: number;
    active: number;
    pending: number;
    suspended: number;
    deactivated: number;
    rejected: number;
  };
  /** Professional types actually present in the data, for the filter options. */
  professionalTypes: string[];
}

export interface AdminMemberDetail {
  membership: import('../services/membershipService').MembershipDetail;
  firstName: string | null;
  lastName: string | null;
  communicationAddress: string | null;
  permanentAddress: string | null;
  id: string;
  applicationId: string;
  fullName: string;
  email: string;
  phone: string | null;
  professionalTitle: string | null;
  professionalType: string;
  institution: string;
  country: string | null;
  biography: string | null;
  researchInterests: string[];
  education: { id: string; degree: string; institution: string; field?: string | null; endYear?: string | null; detail?: string | null }[];
  credentials: {
    id: string;
    title: string;
    issuer: string | null;
    year: string | null;
    type: string;
    fileName: string | null;
    mimeType: string | null;
    sizeBytes: number | null;
    fileSize: string;
    uploadedAt: string;
    fileId: string | null;
  }[];
  credentialsText: string;
  educationText: string;
  researchText: string;
  submittedAt: string;
  status: ApplicationStatusLabel;
  statusValue: 'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewNotes: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  approvalEmailSentAt: string | null;
  approvalEmailError: string | null;
  approvalEmailAttempts: number;
  rejectionEmailSentAt: string | null;
  rejectionEmailError: string | null;
  rejectionEmailAttempts: number;
  slaDays: number;
  statusHistory: { id: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string }[];
  memberId: string | null;
}

/** Raw enum values the transition endpoints expect, unlike the display labels used for filtering. */
export type ProjectStatusValue =
  | 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'PUBLISHED' | 'ARCHIVED';

/** One row of the project review queue, as returned by `GET /admin/projects`. */
export interface AdminProjectRow {
  id: string;
  title: string;
  category: string;
  status: ProjectStatusLabel;
  support: SupportKindLabel[];
  /** ISO timestamp, or null while the project is still a draft. */
  submitted: string | null;
  updated: string;
  views: number;
  priority: string;
  description: string;
  member?: string;
  memberId?: string | null;
  /** Days the project has waited since submission — drives the SLA colouring. */
  queueDays: number;
}

/** Standing KPIs for the queue, computed over every live project rather than the filtered page. */
export interface AdminProjectCounts {
  total: number;
  inReview: number;
  approved: number;
  published: number;
  slaBreach: number; slaTargetDays: number;
  urgent: number;
}

export interface AdminProjectsResult {
  items: AdminProjectRow[];
  pagination: { page: number; limit: number; total: number; pages: number };
  counts: AdminProjectCounts;
  /** Distinct categories actually present in the data, for the filter dropdown. */
  categories: string[];
}

export interface AdminProjectHistoryEntry {
  id: string;
  from: ProjectStatusLabel | null;
  to: ProjectStatusLabel;
  note: string | null;
  actor: string;
  at: string;
}

export interface AdminProjectFile {
  id: string;
  name: string;
  kind: string;
  size: number;
}

export interface AdminProjectDetail extends AdminProjectRow {
  timeline: string | null;
  budget: string | null;
  files: AdminProjectFile[];
  resourceLinks: { id: string; url: string; label: string | null }[];
  history: AdminProjectHistoryEntry[];
  linkedSupport: { id: string; status: string } | null;
}

/** One row of the publication review queue, as `GET /admin/publications` returns it. */
export interface AdminPublicationRow extends PublicationBase {
  /** The submitting member's name and id — the list serializer includes both. */
  author?: string;
  memberId?: string | null;
}

/** Standing editorial KPIs, computed over every publication rather than the filtered page. */
export interface AdminPublicationCounts {
  total: number;
  inReview: number;
  approved: number;
  published: number;
  rejected: number;
  publishedThisMonth: number;
  totalViews: number;
  /** Mean days from submission to approval, or null when nothing has been decided. */
  avgReviewDays: number | null;
}

export interface AdminPublicationsResult {
  items: AdminPublicationRow[];
  pagination: { page: number; limit: number; total: number; pages: number };
  counts: AdminPublicationCounts;
  /** Distinct categories actually present in the data. */
  categories: string[];
}

export interface AdminPublicationHistoryEntry {
  id: string;
  from: PublicationStatusLabel | null;
  to: PublicationStatusLabel;
  note: string | null;
  actor: string;
  at: string;
}

/** One recorded editorial decision. Publications keep a review trail projects do not. */
export interface AdminPublicationReview {
  id: string;
  decision: string;
  comment: string;
  by: string;
  at: string;
}

export interface AdminPublicationDetail extends AdminPublicationRow {
  /** Where the author works — only the detail payload carries it. */
  institution: string | null;
  fullText: string | null;
  orcid: string | null;
  funding: string | null;
  conflicts: string | null;
  ethicsApproval: string | null;
  coverLetter: string | null;
  files: PublicationFile[];
  reviews: AdminPublicationReview[];
  history: AdminPublicationHistoryEntry[];
}

export interface AwardNominationRow {
  id: string;
  reference: string;
  awardName: string;
  division: string | null;
  nomineeName: string;
  nomineeEmail: string;
  nominatorName: string;
  nominatorEmail: string;
  acknowledgementSentAt: string | null;
  /** Set when the nomination notice in the View dialog is delivered. */
  nomineeEmailSentAt: string | null;
  updatedAt: string;
}

export interface AwardNominationDetail extends AwardNominationRow {
  awardCode: string;
  dateOfBirth: string;
  nationality: string;
  qualification: string;
  designation: string;
  institution: string;
  specialisation: string;
  yearsOfContribution: string;
  countryOfResidence: string;
  nomineePhone: string;
  orcid: string | null;
  careerOverview: string;
  principalContributions: string;
  impact: string;
  leadership: string;
  majorAwards: string;
  publications: string;
  patents: string;
  projects: string;
  institutionsEstablished: string;
  societalImpact: string;
  statement: string;
  nominationType: string;
  nominatorDesignation: string;
  nominatorInstitution: string;
  nominatorPhone: string;
  relationship: string;
  checklistCv: boolean;
  checklistStatement: boolean;
  checklistEvidence: boolean;
  checklistHonours: boolean;
  checklistRecommendation: boolean;
  checklistPhotograph: boolean;
  checklistConsent: boolean;
  declaredAt: string;
  createdAt: string;
  nomineeEmailError: string | null;
  nomineeEmailAttempts: number;
}

export interface AwardNomineeEmailResult {
  emailSent: boolean;
  emailError?: string;
  nomineeEmailSentAt: string | null;
  nomineeEmailError: string | null;
  nomineeEmailAttempts: number;
}

export interface CeremonyRegistrationRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  institution: string;
  designation: string | null;
  participationType: 'DELEGATE' | 'STUDENT_POSTER' | 'AWARD_NOMINATION';
  participationLabel: string;
  message: string | null;
  consentAt: string;
  createdAt: string;
  updatedAt: string;
}

async function importMemberWorkbook(path: string, file: File) {
  const body = new FormData();
  body.append('file', file);
  const response = await apiClient.post<Envelope<{ rows: StudentImportRow[] }>>(path, body, { timeout: 120_000 });
  return response.data.data;
}

const get = async (url: string, params?: Record<string, unknown>) => (await apiClient.get<Envelope<unknown>>(url, { params })).data.data;
const post = async (url: string, payload?: unknown) => (await apiClient.post<Envelope<unknown>>(url, payload ?? {})).data.data;
const remove = async (url: string) => (await apiClient.delete<Envelope<unknown>>(url)).data.data;
const patch = async (url: string, payload?: unknown) => (await apiClient.patch<Envelope<unknown>>(url, payload ?? {})).data.data;

export const adminApi = {
  stats: () => get('/admin/stats'),
  members: (params?: Record<string, unknown>) => get('/admin/members', params) as Promise<AdminMembersResult>,
  downloadStudentImportTemplate: async () => {
    const response = await apiClient.get<Blob>('/admin/students/import-template', { responseType: 'blob' });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ifsmhp-students.xlsx';
    link.click();
    URL.revokeObjectURL(url);
  },
  importStudents: (file: File) => importMemberWorkbook('/admin/students/import', file),
  importAwardNominees: (file: File) => importMemberWorkbook('/admin/members/import-award-nominees', file),
  exportMembers: async (params?: Record<string, unknown>) => {
    const response = await apiClient.get('/admin/members/export', { params, responseType: 'blob' });
    const disposition = String(response.headers['content-disposition'] ?? '');
    const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const filename = match?.[1] ? decodeURIComponent(match[1]) : 'ifsmhp-registered-members.xlsx';
    const url = URL.createObjectURL(response.data as Blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
  member: (id: string) => get(`/admin/members/${id}`) as Promise<AdminMemberDetail>,
  reviewMember: (id: string, reviewNotes?: string) => post(`/admin/members/${id}/review`, { reviewNotes }),
  updateApplicant: (id: string, body: {
    firstName?: string;
    lastName?: string;
    professionalTitle?: string;
    professionalType?: string;
    institution?: string;
    country?: string | null;
    phone?: string | null;
    communicationAddress?: string | null;
    permanentAddress?: string | null;
  }) => patch(`/admin/members/${id}`, body) as Promise<AdminMemberDetail>,
  approveMember: (id: string, reviewNotes?: string, memberId?: string, overrides?: { approveWithoutPayment?: boolean; approveRetiredType?: boolean }) =>
    post(`/admin/members/${id}/approve`, { reviewNotes, memberId, ...overrides }) as Promise<ApproveResult>,
  /** Retries a failed acknowledgement. Refused once one has been sent. */
  resendApprovalEmail: (id: string) =>
    post(`/admin/members/${id}/resend-approval-email`) as Promise<{ emailSent: boolean; emailError?: string }>,
  /** Emails the membership certificate. Allowed after the one-time welcome message has already gone out. */
  emailMembershipCertificate: (id: string) =>
    post(`/admin/members/${id}/certificate-email`) as Promise<{ emailSent: boolean; emailError?: string }>,
  rejectMember: (id: string, reason: string) =>
    post(`/admin/members/${id}/reject`, { reason }) as Promise<RejectResult>,
  /** Sends the stored rejection reason. Used for a failed send and for applications rejected before notices were emailed. */
  sendRejectionEmail: (id: string) =>
    post(`/admin/members/${id}/rejection-email`) as Promise<EmailDeliveryResult>,
  projects: (params?: Record<string, unknown>) => get('/admin/projects', params) as Promise<AdminProjectsResult>,
  project: (id: string) => get(`/admin/projects/${id}`) as Promise<AdminProjectDetail>,
  /** Any move in the state machine. Takes the raw enum value, not the display label. */
  transitionProject: (id: string, status: ProjectStatusValue, reviewNotes?: string) =>
    patch(`/admin/projects/${id}/status`, { status, reviewNotes }),
  approveProject: (id: string, reviewNotes?: string) => post(`/admin/projects/${id}/approve`, { reviewNotes }),
  /** Notes are mandatory — the server refuses a rejection under 10 characters. */
  rejectProject: (id: string, reviewNotes: string) => post(`/admin/projects/${id}/reject`, { reviewNotes }),
  publications: (params?: Record<string, unknown>) =>
    get('/admin/publications', params) as Promise<AdminPublicationsResult>,
  publication: (id: string) => get(`/admin/publications/${id}`) as Promise<AdminPublicationDetail>,
  /**
   * Publication transitions take `comment`, not the projects module's
   * `reviewNotes` — the routes read `comment ?? reason`, so the other key
   * validates fine and then silently loses the note.
   */
  transitionPublication: (id: string, status: PublicationStatusValue, comment?: string) =>
    patch(`/admin/publications/${id}/status`, { status, comment }),
  approvePublication: (id: string, comment?: string) => post(`/admin/publications/${id}/approve`, { comment }),
  /** Notes are mandatory — the server refuses a rejection under the publication minimum. */
  rejectPublication: (id: string, comment: string) => post(`/admin/publications/${id}/reject`, { comment }),
  publishPublication: (id: string, comment?: string) => post(`/admin/publications/${id}/publish`, { comment }),
  unpublishPublication: (id: string, comment?: string) => post(`/admin/publications/${id}/unpublish`, { comment }),
  support: (params?: Record<string, unknown>) => get('/admin/support', params),
  completeSupport: (id: string, response?: string) => post(`/admin/support/${id}/complete`, { response }),
  conversations: (params?: Record<string, unknown>) => get('/admin/conversations', params) as Promise<ConversationsResult>,
  conversation: (id: string) => get(`/admin/conversations/${id}`) as Promise<ConversationDetail>,
  /** `internal: true` posts a CRO-only note the member never sees. */
  sendMessage: (id: string, body: string, internal = false, extras: MessageExtras = {}) =>
    post(`/admin/conversations/${id}/messages`, { body, internal, ...extras }),
  /** Same endpoint the member uses — it is auth-gated, not role-gated. */
  uploadFile: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return (await apiClient.post<Envelope<UploadedFile>>('/files/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })).data.data;
  },
  markConversationRead: (id: string) => post(`/admin/conversations/${id}/read`),
  events: (params?: Record<string, unknown>) => get('/admin/events', params),
  createEvent: (payload: unknown) => post('/admin/events', payload),
  updateEvent: (id: string, payload: unknown) => patch(`/admin/events/${id}`, payload),
  inquiries: (params?: Record<string, unknown>) => get('/admin/inquiries', params),
  ceremonyRegistrations: (params?: Record<string, unknown>) => get('/admin/ceremony-registrations', params) as Promise<{ items: CeremonyRegistrationRow[]; pagination: { page: number; limit: number; total: number; pages: number } }>,
  awardNominations: (params?: Record<string, unknown>) => get('/admin/award-nominations', params) as Promise<{ items: AwardNominationRow[]; pagination: { page: number; limit: number; total: number; pages: number } }>,
  exportAwardNominations: async (params?: Record<string, unknown>) => {
    const response = await apiClient.get('/admin/award-nominations/export', { params, responseType: 'blob' });
    const disposition = String(response.headers['content-disposition'] ?? '');
    const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    const filename = match?.[1] ? decodeURIComponent(match[1]) : 'ifsmhp-award-nominations.xlsx';
    const url = URL.createObjectURL(response.data as Blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  },
  awardNomination: (id: string) => get(`/admin/award-nominations/${id}`) as Promise<AwardNominationDetail>,
  emailAwardNominee: (id: string) => post(`/admin/award-nominations/${id}/nominee-email`) as Promise<AwardNomineeEmailResult>,
  deleteAwardNomination: (id: string) => remove(`/admin/award-nominations/${id}`) as Promise<{ id: string; reference: string }>,
  replyInquiry: (id: string, text: string) => post(`/admin/inquiries/${id}/reply`, { text }),
  gallery: (params?: Record<string, unknown>) => get('/admin/gallery', params),
  auditLog: (params?: Record<string, unknown>) => get('/admin/audit-log', params),
  reports: () => get('/admin/reports'),
  settings: () => get('/admin/settings') as Promise<import('../services/settingsService').SettingsSnapshot>,
};
