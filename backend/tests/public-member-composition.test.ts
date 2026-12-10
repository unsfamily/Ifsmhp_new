import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../services/mail.service', () => ({ sendOtpEmail: vi.fn(), verifyTransport: vi.fn(), sendApprovalEmail: vi.fn() }));
import { createApp } from '../app';
import { prisma } from '../config/database';

const app = createApp();
const prefix = `composition-${crypto.randomUUID()}`;
const listedType = `${prefix} scientist`;
const rejectedType = `${prefix} rejected`;
const userIds: string[] = [];

beforeAll(async () => {
  const listed = await prisma.user.create({
    data: {
      fullName: `${prefix} Listed`,
      email: `${prefix}.listed@example.test`,
      role: 'MEMBER',
      status: 'ACTIVE',
      memberProfile: { create: { memberId: `${prefix}-id`, professionalType: listedType, institution: 'Composition Institute' } },
    },
  });
  const rejected = await prisma.user.create({
    data: {
      fullName: `${prefix} Rejected`,
      email: `${prefix}.rejected@example.test`,
      role: 'MEMBER',
      status: 'REJECTED',
      memberProfile: { create: { professionalType: rejectedType, institution: 'Composition Institute' } },
    },
  });
  userIds.push(listed.id, rejected.id);
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe('public member composition', () => {
  it('counts approved directory members by professional type and leaves out rejected applications', async () => {
    const response = await request(app).get('/api/v1/public/stats');
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
    const composition = response.body.data.composition as { total: number; groups: Array<{ type: string; count: number }> };
    const listed = composition.groups.find((group) => group.type === listedType);
    expect(listed).toEqual({ type: listedType, count: 1 });
    expect(composition.groups.some((group) => group.type === rejectedType)).toBe(false);
    expect(composition.total).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(composition)).not.toContain(prefix + '.listed@example.test');
  });
});
