import { describe, expect, it } from 'vitest';
import { AWARD_NOMINEE_TYPE, legacyMembershipPolicy, hidesAcademicBackground, isApplicationFeeExempt, isAwardNominee, isCvOptional, isRetiredProfessionalType, isSchoolStudent, SCHOOL_STUDENT_TYPE, skipsRegistrationEmailOtp, STEM_COLLEGE_STUDENT_TYPE } from '../domain/membership';
import { approvalProblems, evidenceKinds } from '../services/membership-policy.service';

const required = { ...legacyMembershipPolicy, requireProfile: true, requireCredential: true };

describe('student registration evidence', () => {
  it('keeps credentials required for a professional applicant and does not require a CV', () => {
    expect(evidenceKinds(required, 'Psychologist')).toEqual(['CREDENTIAL']);
    expect(isApplicationFeeExempt('Psychologist')).toBe(false);
  });

  it('drops credential files for college and school students', () => {
    expect(isApplicationFeeExempt('Student')).toBe(true);
    expect(isCvOptional(STEM_COLLEGE_STUDENT_TYPE)).toBe(true);
    expect(evidenceKinds(required, 'Student')).toEqual([]);
    expect(evidenceKinds(required, STEM_COLLEGE_STUDENT_TYPE)).toEqual(['CREDENTIAL']);
    expect(isSchoolStudent(SCHOOL_STUDENT_TYPE)).toBe(true);
    expect(evidenceKinds(required, SCHOOL_STUDENT_TYPE)).toEqual([]);
    expect(isSchoolStudent('Student')).toBe(false);
    expect(hidesAcademicBackground('Student')).toBe(true);
    expect(hidesAcademicBackground(SCHOOL_STUDENT_TYPE)).toBe(true);
    expect(hidesAcademicBackground(STEM_COLLEGE_STUDENT_TYPE)).toBe(false);
    expect(hidesAcademicBackground('Psychologist')).toBe(false);
    expect(skipsRegistrationEmailOtp('Student')).toBe(true);
    expect(skipsRegistrationEmailOtp(' Student ')).toBe(true);
    expect(skipsRegistrationEmailOtp(SCHOOL_STUDENT_TYPE)).toBe(false);
    expect(skipsRegistrationEmailOtp(STEM_COLLEGE_STUDENT_TYPE)).toBe(false);
    expect(skipsRegistrationEmailOtp('Psychologist')).toBe(false);
    expect(isAwardNominee(AWARD_NOMINEE_TYPE)).toBe(true);
    expect(isApplicationFeeExempt(AWARD_NOMINEE_TYPE)).toBe(true);
    expect(evidenceKinds(required, AWARD_NOMINEE_TYPE)).toEqual([]);
    expect(hidesAcademicBackground(AWARD_NOMINEE_TYPE)).toBe(false);
    expect(skipsRegistrationEmailOtp(AWARD_NOMINEE_TYPE)).toBe(false);
  });

  it('treats only the retired Others category as ineligible for approval', () => {
    expect(isRetiredProfessionalType('Others')).toBe(true);
    expect(isRetiredProfessionalType(' others ')).toBe(true);
    expect(isRetiredProfessionalType('Other Mental Health Professional')).toBe(false);
    const application = {
      archivedAt: null,
      policySnapshot: null,
      profile: { professionalType: 'Psychologist', credentials: [] },
      referrals: [],
      referenceLetters: [],
    };
    expect(approvalProblems({ ...application, profile: { professionalType: 'Others', credentials: [] } } as never)).toEqual([
      'The professional type Others is no longer accepted, so this application cannot be approved.',
    ]);
    expect(approvalProblems(application as never)).toEqual([]);
    expect(approvalProblems({
      ...application,
      policySnapshot: required,
      profile: { professionalType: 'Student', credentials: [] },
      charges: [],
    } as never)).toEqual([]);
    expect(approvalProblems({
      ...application,
      policySnapshot: { ...required, applicationFeeEnabled: false },
      evidenceReviewedAt: new Date(),
      profile: { professionalType: 'Psychologist', credentials: [] },
      charges: [],
    } as never)).toEqual(['Required Credentials document is missing.']);
  });
});
