/**
 * Switch an offer on or off. Off: it leaves the catalogue, so the website and
 * the app stop showing it, and it can no longer be sold.
 *   TITLE="BLACK FRIDAY" ACTIVE=false npx tsx scripts/set-offer-active.ts
 */
import { prisma } from '../src/lib/prisma.js';

async function main() {
  const active = process.env.ACTIVE === 'true';
  if (!['true', 'false'].includes(process.env.ACTIVE ?? '')) throw new Error('Set ACTIVE=true or ACTIVE=false.');
  const o = await prisma.offer.findFirst({ where: { title: process.env.TITLE ?? 'BLACK FRIDAY', archived: false } });
  if (!o) throw new Error('No such offer');
  await prisma.offer.update({ where: { id: o.id }, data: { active } });
  console.log(`${o.title}: ${o.active ? 'on' : 'off'} → ${active ? 'on' : 'off'}`);
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
