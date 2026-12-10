/** Keep in sync with backend/domain/membership.ts applicant category helpers. */
export const APPLICATION_FEE_EXEMPT_TYPE = 'Student';
export const SCHOOL_STUDENT_TYPE = 'School Student';
export const STEM_COLLEGE_STUDENT_TYPE = 'STEM Student (joining college)';
/** Imported from an award-nomination workbook. Do not offer it in the professional-type list. */
export const AWARD_NOMINEE_TYPE = 'Award Nominee';
/** Retired registration category. Do not offer it in the professional-type list. */
export const RETIRED_PROFESSIONAL_TYPE = 'Others';
/** Keep in sync with backend/services/membership-policy.service.ts. */
export const UNPAID_APPLICATION_FEE_PROBLEM = 'Record the application fee payment or approve a waiver.';
export const RETIRED_PROFESSIONAL_TYPE_PROBLEM = 'The professional type Others is no longer accepted, so this application cannot be approved.';
export const ARCHIVED_APPLICATION_PROBLEM = 'Restore the archived application first.';
export const EVIDENCE_REVIEW_PROBLEM = 'Confirm that the required documents and references have been reviewed.';
export const isRetiredProfessionalType = (professionalType: string) => professionalType.trim().toLowerCase() === RETIRED_PROFESSIONAL_TYPE.toLowerCase();
export const PROFESSIONAL_TYPES = [
  'Research Scholar / Scientist',
  'Psychiatrist',
  'Psychologist',
  'Counselor',
  'Professor',
  'Therapist',
  'Practitioner in AYUSH',
  'Social Worker',
  'Doctoral Candidate',
  'Student',
  SCHOOL_STUDENT_TYPE,
  STEM_COLLEGE_STUDENT_TYPE,
  'Academic Researcher',
  'Mental Health Professional',
  'Public Servant',
  'Physical Education',
] as const;
const FEE_EXEMPT_TYPES = new Set([APPLICATION_FEE_EXEMPT_TYPE, SCHOOL_STUDENT_TYPE, STEM_COLLEGE_STUDENT_TYPE, AWARD_NOMINEE_TYPE]);
export const isApplicationFeeExempt = (professionalType: string) => FEE_EXEMPT_TYPES.has(professionalType.trim());
export const isSchoolStudent = (professionalType: string) => professionalType.trim() === SCHOOL_STUDENT_TYPE;
/** Students and school students are not asked for credentials or education. STEM students joining college still answer those questions. */
export const hidesAcademicBackground = (professionalType: string) => {
  const type = professionalType.trim();
  return type === APPLICATION_FEE_EXEMPT_TYPE || type === SCHOOL_STUDENT_TYPE;
};
export const isCvOptional = (professionalType: string) => FEE_EXEMPT_TYPES.has(professionalType.trim());
/** Keep in sync with backend/domain/membership.ts. College Student applications omit the photograph and credential file. */
export const isCollegeStudent = (professionalType: string) => professionalType.trim() === APPLICATION_FEE_EXEMPT_TYPE;
/** Keep in sync with backend/domain/membership.ts. Only the Student category skips the registration email code. */
export const skipsRegistrationEmailOtp = isCollegeStudent;
