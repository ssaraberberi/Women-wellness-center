import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, makeUser, prisma, resetDb } from './helpers.js';

describe('admin views the app as an instructor', () => {
  beforeEach(resetDb);
  afterAll(() => prisma.$disconnect());

  it('gives a read-only session: reads work, every change is refused', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });

    const r = await app.inject({ method: 'POST', url: `/admin/staff/${coach.id}/view-as`, headers: admin.auth });
    expect(r.statusCode).toBe(200);
    const auth = { authorization: `Bearer ${r.json().accessToken}` };

    const me = await app.inject({ method: 'GET', url: '/me', headers: auth });
    expect(me.json().id).toBe(coach.id);
    expect((await app.inject({ method: 'GET', url: '/staff/hours', headers: auth })).statusCode).toBe(200);

    const write = await app.inject({ method: 'PUT', url: '/staff/availability-preferences', headers: auth, payload: { slots: [] } });
    expect(write.statusCode).toBe(403);
    expect(write.json().error.code).toBe('READ_ONLY');
    // Admin routes stay closed: the session is the instructor's, not the admin's.
    expect((await app.inject({ method: 'GET', url: '/admin/staff', headers: auth })).statusCode).toBe(403);

    expect(await prisma.auditLog.count({ where: { action: 'staff.view_as', entityId: coach.id } })).toBe(1);
  });

  it('is for admins only, and only for team members', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });
    const client = await makeUser('CLIENT');
    expect((await app.inject({ method: 'POST', url: `/admin/staff/${client.id}/view-as`, headers: coach.auth })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/admin/staff/${client.id}/view-as`, headers: admin.auth })).statusCode).toBe(404);
  });

  it('stops working once the admin is no longer an admin', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const coach = await makeUser('STAFF', { instructor: true });
    const token = (await app.inject({ method: 'POST', url: `/admin/staff/${coach.id}/view-as`, headers: admin.auth })).json().accessToken;
    await prisma.user.update({ where: { id: admin.id }, data: { status: 'DISABLED' } });
    expect((await app.inject({ method: 'GET', url: '/me', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(401);
  });
});
