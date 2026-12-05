import { DateTime } from 'luxon';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, makeUser, prisma, resetDb } from './helpers.js';
import { TZ, dbDate } from '../src/lib/time.js';
import { weekOfMonth } from '../src/services/schedule.js';
import { testOutbox } from '../src/services/mail.js';

describe('instructor grid', () => {
  beforeEach(async () => {
    await resetDb();
    testOutbox.length = 0;
  });
  afterAll(() => prisma.$disconnect());

  it('splits the month into four weeks', () => {
    expect([1, 7, 8, 14, 15, 21, 22, 28, 31].map((d) => weekOfMonth(`2026-12-${String(d).padStart(2, '0')}`))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 4]);
  });

  it('sets the instructor of every upcoming class by week of the month, booked or not, and notifies nobody', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const almira = await makeUser('STAFF', { instructor: true });
    const neda = await makeUser('STAFF', { instructor: true });
    const type = await prisma.classType.create({ data: { name: 'Reformer' } });
    // A Monday 18:00 slot taught by Almira, every week.
    await prisma.classScheduleTemplate.create({
      data: { classTypeId: type.id, instructorId: almira.id, weekday: 1, startTime: '18:00', durationMin: 50, capacity: 5, validFrom: dbDate('2026-01-01') },
    });
    await app.inject({ method: 'POST', url: '/admin/templates/generate', headers: admin.auth });

    const g = await app.inject({ method: 'GET', url: '/admin/timetable-grid', headers: admin.auth });
    expect(g.json().slots).toEqual([{ weekday: 1, startTime: '18:00', durationMin: 50, className: 'Reformer', weeks: [almira.id, almira.id, almira.id, almira.id] }]);

    // Neda takes the second week of every month.
    const cells = [1, 2, 3, 4].map((week) => ({ weekday: 1, startTime: '18:00', week, instructorId: week === 2 ? neda.id : almira.id }));
    const r = await app.inject({ method: 'PUT', url: '/admin/timetable-grid', headers: admin.auth, payload: { cells } });
    expect(r.statusCode).toBe(200);

    const sessions = await prisma.classSession.findMany({ where: { startsAt: { gt: new Date() } }, orderBy: { startsAt: 'asc' } });
    expect(sessions.length).toBeGreaterThan(4);
    for (const s of sessions) {
      const date = DateTime.fromJSDate(s.startsAt).setZone(TZ).toISODate()!;
      expect(s.instructorId).toBe(weekOfMonth(date) === 2 ? neda.id : almira.id);
    }
    expect(testOutbox.length).toBe(0);
    expect(await prisma.notification.count()).toBe(0);

    const again = await app.inject({ method: 'GET', url: '/admin/timetable-grid', headers: admin.auth });
    expect(again.json().slots[0].weeks).toEqual([almira.id, neda.id, almira.id, almira.id]);
    expect(again.json().validUntil).toBe(DateTime.now().setZone(TZ).plus({ months: 3 }).toISODate());
  });

  it('lets the admin set an instructor\'s availability, and the grid returns it', async () => {
    const app = await getApp();
    const admin = await makeUser('ADMIN');
    const almira = await makeUser('STAFF', { instructor: true });
    const slots = [{ weekday: 1, startTime: '07:00', endTime: '09:00' }, { weekday: 1, startTime: '16:00', endTime: '21:00' }];
    expect((await app.inject({ method: 'PUT', url: `/admin/staff/${almira.id}/availability`, headers: admin.auth, payload: { slots } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'PUT', url: `/admin/staff/${almira.id}/availability`, headers: admin.auth, payload: { slots: [{ weekday: 1, startTime: '10:00', endTime: '09:00' }] } })).statusCode).toBe(400);
    const g = await app.inject({ method: 'GET', url: '/admin/timetable-grid', headers: admin.auth });
    expect(g.json().instructors.find((i: { id: string }) => i.id === almira.id).availability).toEqual(expect.arrayContaining(slots));
    expect((await app.inject({ method: 'PUT', url: `/admin/staff/${almira.id}/availability`, headers: almira.auth, payload: { slots } })).statusCode).toBe(403);
  });

  it('is for admins only', async () => {
    const app = await getApp();
    const coach = await makeUser('STAFF', { instructor: true });
    expect((await app.inject({ method: 'PUT', url: '/admin/timetable-grid', headers: coach.auth, payload: { cells: [] } })).statusCode).toBe(403);
  });
});
