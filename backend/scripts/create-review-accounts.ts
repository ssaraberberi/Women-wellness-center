/**
 * Accounts for Apple / Google app review: a client with a package and an
 * instructor. They sign in with a username (or email) and a DUA code as the
 * password, so the reviewer needs no inbox. Running it again gives both a new
 * code (printed) and keeps everything else.
 *
 *   npx tsx scripts/create-review-accounts.ts --apply
 *
 * The client's package has no order and no payment: it is not revenue and
 * nothing is owed. The instructor has no classes, so no real client sees her.
 * Names say "Demo … (App Review)" and never "test", so scripts that clear
 * test accounts leave them alone.
 */
import { prisma } from '../src/lib/prisma.js';
import { hashPassword, loginCode } from '../src/lib/password.js';
import { activatePurchase } from '../src/services/orders.js';

const APPLY = process.argv.includes('--apply');
const CLIENT = { username: 'demo.kliente', email: 'review-client@dua-pilates.com', firstName: 'Demo', lastName: 'Kliente (App Review)' };
const STAFF = { username: 'demo.instruktore', email: 'review-instructor@dua-pilates.com', firstName: 'Demo', lastName: 'Instruktore (App Review)' };

async function upsertUser(p: typeof CLIENT, role: 'CLIENT' | 'STAFF', code: string) {
  const passwordHash = await hashPassword(code);
  const existing = await prisma.user.findFirst({ where: { OR: [{ username: p.username }, { email: p.email }] } });
  if (existing) {
    return prisma.user.update({ where: { id: existing.id }, data: { passwordHash, status: 'ACTIVE', role, username: p.username, email: p.email, emailVerifiedAt: new Date() } });
  }
  return prisma.user.create({
    data: {
      email: p.email, username: p.username, role, status: 'ACTIVE', passwordHash, emailVerifiedAt: new Date(),
      profile: { create: { firstName: p.firstName, lastName: p.lastName, language: 'en' } },
      notificationPrefs: { create: { emailEnabled: false } },
    },
  });
}

async function main() {
  if (!APPLY) { console.log('Preview: run with --apply to create or refresh the two review accounts.'); return; }
  const clientCode = loginCode(), staffCode = loginCode();
  const client = await upsertUser(CLIENT, 'CLIENT', clientCode);
  const staff = await upsertUser(STAFF, 'STAFF', staffCode);
  await prisma.staffProfile.upsert({ where: { userId: staff.id }, update: { isInstructor: true, active: true }, create: { userId: staff.id, isInstructor: true, active: true, bio: 'Demo account for app review.' } });

  // A package with sessions left, so the reviewer can book a class.
  const live = await prisma.creditWallet.findFirst({ where: { userId: client.id, remaining: { gt: 0 }, expiresAt: { gt: new Date() }, purchase: { status: 'ACTIVE' } } });
  if (!live) {
    const product = await prisma.membershipProduct.findFirst({ where: { active: true, kind: 'PACKAGE', classCredits: 8 } });
    if (!product) throw new Error('No active 8-class package to copy');
    await prisma.$transaction(async (tx) => {
      const p = await tx.membershipPurchase.create({
        data: { userId: client.id, productId: product.id, status: 'PENDING_PAYMENT', nameSnapshot: product.name, priceSnapshot: 0, classCredits: product.classCredits, validityDays: 90, termsSnapshot: 'Demo package for app review.' },
      });
      await activatePurchase(tx, p.id);
    });
  }
  const wallet = await prisma.creditWallet.findFirst({ where: { userId: client.id, purchase: { status: 'ACTIVE' } }, orderBy: { expiresAt: 'desc' } });
  console.log(`client:     username ${CLIENT.username} (or ${CLIENT.email}) · code ${clientCode} · sessions ${wallet?.remaining ?? 0}`);
  console.log(`instructor: username ${STAFF.username} (or ${STAFF.email}) · code ${staffCode}`);
}

main()
  .catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
