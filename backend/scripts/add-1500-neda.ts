/**
 * A 15:00 Reformer class with Neda on every open day that lacks one (weekly
 * slot + its classes up to the horizon). Nobody is notified.
 *   npx tsx scripts/add-1500-neda.ts [--apply]
 */
import { DateTime } from 'luxon';
import { prisma } from '../src/lib/prisma.js';
import { getSettings, audit } from '../src/lib/settings.js';
import { TZ, dbDate } from '../src/lib/time.js';
import { generateSessions } from '../src/services/schedule.js';

const APPLY = process.argv.includes('--apply');
const NEDA = '1a8d9462-8f21-4b24-bb20-93b3bf536e89';

async function main() {
  const settings = await getSettings();
  const open = Object.entries(settings.openingHours as Record<string, unknown>).filter(([, v]) => v).map(([k]) => Number(k));
  const like = await prisma.classScheduleTemplate.findFirstOrThrow({ where: { active: true, startTime: '16:00', weekday: 2 } });
  const today = DateTime.now().setZone(TZ).toISODate()!;
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', isOwner: true, status: 'ACTIVE' } });
  for (const wd of open) {
    const has = await prisma.classScheduleTemplate.findFirst({ where: { active: true, weekday: wd, startTime: '15:00' } });
    if (has) { console.log(`wd ${wd}: already has 15:00 (instructor ${has.instructorId === NEDA ? 'Neda' : has.instructorId})`); continue; }
    console.log(`wd ${wd}: ${APPLY ? 'adding' : 'would add'} 15:00 ${like.durationMin} min, ${like.capacity} places, Neda`);
    if (APPLY) {
      const t = await prisma.classScheduleTemplate.create({ data: { classTypeId: like.classTypeId, instructorId: NEDA, weekday: wd, startTime: '15:00', durationMin: like.durationMin, capacity: like.capacity, validFrom: dbDate(today) } });
      if (admin) await audit(prisma, admin.id, 'template.create', 'class_schedule_template', t.id, { weekday: wd, startTime: '15:00', instructor: 'Neda', by: 'script' });
    }
  }
  if (APPLY) console.log('classes created:', await generateSessions());
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
