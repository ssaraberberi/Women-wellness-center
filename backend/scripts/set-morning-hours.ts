/**
 * Set the hours a morning-plan client may book (classes starting within them, inclusive).
 *   FROM=09:00 UNTIL=15:00 npx tsx scripts/set-morning-hours.ts
 */
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const from = process.env.FROM?.trim();
  const until = process.env.UNTIL?.trim();
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!from || !until || !hhmm.test(from) || !hhmm.test(until) || from >= until) throw new Error('Set FROM and UNTIL as HH:mm, FROM before UNTIL.');
  const before = await prisma.studioSettings.findUnique({ where: { id: 1 } });
  console.log(`before: ${before?.morningFrom}–${before?.morningUntil}`);
  const after = await prisma.studioSettings.update({ where: { id: 1 }, data: { morningFrom: from, morningUntil: until } });
  console.log(`after:  ${after.morningFrom}–${after.morningUntil}`);
  const n = await prisma.userProfile.count({ where: { morningOnly: true } });
  console.log(`morning-plan clients: ${n}`);
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
