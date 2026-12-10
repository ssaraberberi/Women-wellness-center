// Read-only: how clients split by what they bought, to shape the admin filters.
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
(async () => {
  const products = await prisma.membershipProduct.findMany({ select: { kind: true, name: true, classCredits: true, validityDays: true, active: true } });
  console.log('PRODUCTS', JSON.stringify(products));
  const byKind = await prisma.membershipPurchase.groupBy({ by: ['status'], _count: true });
  console.log('PURCHASE STATUS', JSON.stringify(byKind));
  const clients = await prisma.user.findMany({ where: { role: 'CLIENT', status: { not: 'DELETED' } }, select: { id: true, status: true, purchases: { select: { status: true, product: { select: { kind: true } } } } } });
  const c: Record<string, number> = {};
  for (const u of clients) {
    const kinds = [...new Set(u.purchases.filter((p) => p.status !== 'CANCELLED').map((p) => p.product.kind))].sort().join('+') || 'none';
    c[u.status + ':' + kinds] = (c[u.status + ':' + kinds] ?? 0) + 1;
  }
  console.log('CLIENTS', clients.length, JSON.stringify(c));
  await prisma.$disconnect();
})();
