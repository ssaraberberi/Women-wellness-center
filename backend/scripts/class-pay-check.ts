/** Read-only: December staff payments as they stand, by person, and any class paid twice. */
import { prisma } from '../src/lib/prisma.js';
(async () => {
  const rows = await prisma.staffPayout.findMany({ where: { paidOn: { gte: new Date('2026-12-01T00:00:00Z') } }, include: { staff: { include: { user: { include: { profile: true } } } } } });
  const by: Record<string, { n: number; total: number; auto: number; manual: number }> = {};
  for (const r of rows) {
    const k = r.staff.user.profile!.firstName;
    by[k] ??= { n: 0, total: 0, auto: 0, manual: 0 };
    by[k].n++; by[k].total += r.amount; r.createdById ? by[k].manual++ : by[k].auto++;
  }
  console.log('BY', JSON.stringify(by));
  console.log('TOTAL', rows.reduce((s, r) => s + r.amount, 0));
  console.log('LINKED-MANUAL', rows.filter((r) => r.createdById && r.sessionId).length);
  await prisma.$disconnect();
})();
