/** Read-only: opening hours, the 15:00 weekly slots, and how a usual slot looks. */
import { prisma } from '../src/lib/prisma.js';
import { getSettings } from '../src/lib/settings.js';
import { fromDbDate } from '../src/lib/time.js';

async function main() {
  const s = await getSettings();
  console.log('openingHours', JSON.stringify(s.openingHours), 'horizon', s.scheduleHorizonDays);
  const t = await prisma.classScheduleTemplate.findMany({ where: { OR: [{ startTime: { in: ['14:00', '15:00', '16:00'] } }] }, include: { classType: true, instructor: { include: { user: { include: { profile: true } } } } }, orderBy: [{ startTime: 'asc' }, { weekday: 'asc' }] });
  for (const x of t) console.log(x.startTime, 'wd', x.weekday, x.active ? 'ACTIVE' : 'off', x.classType.name, x.durationMin, 'cap', x.capacity, x.instructor?.user.profile?.firstName ?? '-', fromDbDate(x.validFrom), x.validUntil ? fromDbDate(x.validUntil) : '');
  const neda = await prisma.staffProfile.findMany({ where: { user: { profile: { firstName: { equals: 'Neda', mode: 'insensitive' } } } }, include: { user: { include: { profile: true } }, staffAvailability: true } });
  for (const n of neda) console.log('neda', n.userId, n.active, n.isInstructor, JSON.stringify(n.staffAvailability.map((a) => `${a.weekday} ${a.startTime}-${a.endTime}`)));
  console.log('grid rows', await prisma.timetableAssignment.count(), 'at 15:00', await prisma.timetableAssignment.count({ where: { startTime: '15:00' } }));
  const now = new Date();
  const s15 = await prisma.classSession.findMany({ where: { startsAt: { gt: now } }, select: { startsAt: true, status: true, instructorId: true } });
  const at15 = s15.filter((x) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tirane', hour: '2-digit', minute: '2-digit' }).format(x.startsAt) === '15:00');
  console.log('upcoming 15:00 sessions', at15.length, JSON.stringify(at15.slice(0, 5)));
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
