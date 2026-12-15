import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';

/** Override vitest.config env so this file loads the production-default closed gate. */
vi.hoisted(() => {
  process.env.AWARD_NOMINATION_CLOSED = 'true';
});

vi.mock('../services/mail.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/mail.service')>();
  return {
    ...actual,
    sendAwardNominationAcknowledgement: vi.fn(async () => true),
    sendAwardNomineeNotice: vi.fn(async () => undefined),
  };
});

import { createApp } from '../app';
import { prisma } from '../config/database';
import { AWARD_NOMINATION_CLOSED, AWARD_NOMINATION_CLOSED_MESSAGE } from '../domain/award-nomination';

const app = createApp();
const prefix = `award-closed-${randomUUID().slice(0, 8)}`;
const path = '/api/v1/public/awards/second-international/nominations';
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

afterAll(async () => {
  await prisma.awardNomination.deleteMany({ where: { nomineeEmailNormalized: { contains: prefix } } });
  await prisma.$disconnect();
});

describe('award nomination closed gate', () => {
  it('loads with nominations closed when AWARD_NOMINATION_CLOSED is not false', () => {
    expect(AWARD_NOMINATION_CLOSED).toBe(true);
  });

  it('rejects submit with 403 and does not persist a nomination', async () => {
    const email = `${prefix}-nominee@example.test`;
    const before = await prisma.awardNomination.count({ where: { nomineeEmailNormalized: email } });

    const cv = await request(app).post('/api/v1/files/registration').attach('file', pdf, { filename: `${prefix}-cv.pdf`, contentType: 'application/pdf' });
    const photo = await request(app).post('/api/v1/files/registration').attach('file', png, { filename: `${prefix}-photo.png`, contentType: 'image/png' });
    expect(cv.status).toBe(201);
    expect(photo.status).toBe(201);

    const response = await request(app).post(path).send({
      awardCode: 'SWAMINATHAN',
      division: 'EXCELLENCE',
      nomineeName: `Nominee ${prefix}`,
      dateOfBirth: '1 January 1970',
      nationality: 'Indian',
      qualification: 'PhD',
      designation: 'Professor',
      institution: `Institute ${prefix}`,
      yearsOfContribution: '20',
      countryOfResidence: 'India',
      nomineeEmail: email,
      nomineePhone: '+919876543210',
      careerOverview: 'Career overview',
      principalContributions: 'Principal contributions',
      majorAwards: 'Prior distinctions',
      publications: 'Selected publications',
      projects: 'Research projects',
      statement: `Statement ${prefix}`,
      nominationType: 'COLLEAGUE',
      nominatorName: `Nominator ${prefix}`,
      nominatorDesignation: 'Director',
      nominatorInstitution: `College ${prefix}`,
      nominatorEmail: `${prefix}-nominator@example.test`,
      nominatorPhone: '+919876543211',
      relationship: 'Professional colleague',
      cv: { fileId: cv.body.data.id, claimToken: cv.body.data.claimToken },
      photo: { fileId: photo.body.data.id, claimToken: photo.body.data.claimToken },
      declaration: true,
    });

    expect(response.status, JSON.stringify(response.body)).toBe(403);
    expect(response.body.message).toBe(AWARD_NOMINATION_CLOSED_MESSAGE);
    expect(response.body.success).not.toBe(true);
    expect(await prisma.awardNomination.count({ where: { nomineeEmailNormalized: email } })).toBe(before);
  });
});
