import { prisma } from '../lib/prisma.js';
import { getSettings } from '../lib/settings.js';
import { dbDate, studioDate, studioDayRange } from '../lib/time.js';

/** Classes from this day on are paid by the app; earlier ones were settled by hand. */
export const CLASS_PAY_FROM = '2026-12-01';

/**
 * After a class is over, its instructor earns the studio's class pay — as a
 * staff payment dated the day of the class. Only classes that took place with
 * at least one booking: an empty class means she did not come in. Once per
 * class (the payment carries the class), so running this again changes nothing.
 */
export async function accrueClassPay(now = new Date()) {
  const { classPay } = await getSettings();
  if (classPay <= 0) return 0;
  const sessions = await prisma.classSession.findMany({
    where: {
      startsAt: { gte: studioDayRange(CLASS_PAY_FROM).from },
      endsAt: { lte: now },
      status: { not: 'CANCELLED' },
      instructorId: { not: null },
      bookings: { some: { status: 'BOOKED' } },
      payout: null,
    },
    select: { id: true, instructorId: true, startsAt: true },
  });
  if (!sessions.length) return 0;
  const r = await prisma.staffPayout.createMany({
    data: sessions.map((s) => ({ staffId: s.instructorId!, sessionId: s.id, amount: classPay, paidOn: dbDate(studioDate(s.startsAt)), method: 'CASH' as const })),
    skipDuplicates: true,
  });
  return r.count;
}
