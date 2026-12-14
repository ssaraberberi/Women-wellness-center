/* ============================================================
   DUA — what a new database needs before anyone can use it
   ------------------------------------------------------------
   Not the packages. The studio writes those herself, in the admin, and
   the app must never put one there: a package that reappears because a
   deployment restarted is not a package anybody can manage.

   What is here is the little that cannot be entered through a screen,
   because without it there is no screen to enter it through: the two
   class types everything else refers to, the switch that keeps prices
   off the website, and the administrator registration code — without
   which an empty database has no way to make its first administrator.

   Written once, to a database that has never had it, and then never
   again: the check is for the presence of settings.catalogue_version,
   not for a version mismatch. Whatever is in those tables afterwards is
   the studio's.

   If you are tempted to add rows here that belong to the studio —
   packages, prices, class times — that is what the admin screens are
   for. This file learned that the hard way; see the undo below.
   ============================================================ */

export const VERSION = '2026-12-14a';

/* ---------- the launch offers ----------
   The three offers the studio opens with, as she described them. Written
   once, to a database that does not have them yet; from then on they are
   hers to edit, deactivate or archive under Offers, and nothing here ever
   writes them again. An offer is never deleted — reservations keep its
   terms — so `do nothing` on the id is enough to never bring one back. */
export const LAUNCH_OFFERS = `
insert into offers (id, title, description, description_en, kind, price_all, original_all, lines, validity_days,
                    starts_on, ends_on, persons, together, eligibility, eligibility_en, active, sort)
values ('dua-duo', 'DUA DUO',
        'Dy vajza, dy herë në javë: 8 klasa secila, çdo muaj.',
        'Two girls, twice a week: 8 classes each, every month.',
        'bundle', 12000, 14500, '[{"types":["reformer"],"total":8}]', 30,
        null, '2026-11-30', 2, true,
        'Për dy persona që rezervojnë bashkë.', 'For two people booking together.', true, 1)
on conflict (id) do nothing;

insert into offers (id, title, description, description_en, kind, discount_pct, max_redemptions, new_customers_only,
                    eligibility, eligibility_en, active, sort)
values ('founding-girls', 'FOUNDING GIRLS',
        '30 vajzat e para që bashkohen me DUA marrin 15% ulje në paketën e parë.',
        'The first 30 girls who join DUA get 15% off their first package.',
        'discount', 15, 30, true,
        'Vetëm për kliente të reja, një herë për person, në abonimet mujore dhe paketat e klasave.',
        'New clients only, once per person, on monthly memberships and class packages.', true, 2)
on conflict (id) do nothing;

insert into offers (id, title, description, description_en, kind, friend_required, friend_new, bonus_classes,
                    bonus_to, bonus_when, eligibility, eligibility_en, active, sort)
values ('bring-a-bestie', 'BRING A BESTIE',
        'Eja me një shoqe në DUA. Kur ajo blen një paketë, të dyja merrni 1 klasë bonus.',
        'Bring a friend to DUA. When she buys a package too, you both get 1 bonus class.',
        'bonus', true, true, 1, 'both', 'friend_paid',
        'Shoqja jote duhet të jetë e re në DUA.', 'Your friend must be new to DUA.', true, 3)
on conflict (id) do nothing;
`;

/* The names are not known to the code: a row here is what makes
   "Reformer" appear in the app, and a third row would add a third kind. */
const BOOTSTRAP = `
insert into class_types (id, name, short_name, sort) values
  ('reformer', 'Reformer Pilates', 'Reformer', 1),
  ('spa',      'Spa',              'Spa',      2)
on conflict (id) do nothing;

insert into settings (key, value) values ('show_prices', 'off')
on conflict (key) do nothing;
`;

/* ---------- the undo ----------
   One build of this file, 2026-10-11a, wrote a catalogue of twenty-one
   packages into whatever database it found. That was the wrong call —
   the studio enters her own, and the website is where the public list
   lives — so this takes exactly those rows back out, once, and only
   from a database that build wrote to.

   A row anybody has actually used is left alone: a membership pointing
   at a package is a record of money, and nothing here is worth breaking
   it for. Allowances follow the package by cascade. */
const WRITTEN_BY_A = [
  'try-dua', 'single', 'start', 'routine', 'glow', 'obsessed',
  'relax', 'lymph', 'sculpt', 'deep', 'spa-signature',
  'relax-pack', 'lymph-pack', 'sculpt-pack',
  'reset', 'routine-relax', 'sculpt-combo', 'light-lean', 'balance', 'weekend', 'duo'
];

async function undoA(client) {
  const gone = await client.query(
    `delete from plans
      where id = any($1::text[])
        and not exists (select 1 from memberships m where m.plan_id = plans.id)
      returning id`, [WRITTEN_BY_A]);
  const kept = await client.query(
    `select id from plans where id = any($1::text[])`, [WRITTEN_BY_A]);
  console.log('removed ' + gone.rowCount + ' package(s) a previous build had written' +
    (kept.rowCount ? '; kept ' + kept.rows.map(r => r.id).join(', ') + ' — somebody has a membership on them' : ''));
}

/* ---------- the administrator registration code ----------
   Whoever types this at /app → Register becomes an administrator, and on
   an empty database nobody can become one without it. It is the one
   secret in this file, so it is not written into the repository:
   ADMIN_REGISTRATION_CODE if the deployment sets one, otherwise a random
   code written to the log, where the operator can read it and nobody
   else can. Only ever when the database has none — a code already there
   belongs to the studio, and putting an old one back would be worse than
   leaving it alone. */
function freshCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = n => Array.from({ length: n }, () => a[Math.floor(Math.random() * a.length)]).join('');
  return 'DUA-' + pick(4) + '-' + pick(4);
}

async function adminCode(client) {
  const have = await client.query("select 1 from settings where key = 'admin_registration_code'");
  if (have.rowCount) return;
  const code = process.env.ADMIN_REGISTRATION_CODE || freshCode();
  await client.query(
    `insert into settings (key, value) values ('admin_registration_code', $1)
     on conflict (key) do nothing`, [code]);
  console.log('this database had no administrator registration code; it is now ' + code +
              ' — change it from the admin screen once you are in.');
}

/* ---------- the spa price list of December 2026 ----------
   The studio's new spa prices (her price list of 14 Dec 2026), written
   once to the studio's database. The admin screen these rows were entered
   through is gone (the app took it over), so this is how her list reaches
   the website this time. Once applied, nothing here writes them again. */
const SPA_PRICES_2026_12 = `
-- Existing treatments: new names, durations and prices.
update plans set name = '30 min • masazh relaksues', rhythm = '30 min', rhythm_en = '30 min', price_all = 3000 where id = 'relax-30';
update plans set name = '60 min • masazh relaksues për të gjithë trupin', rhythm = '60 min', rhythm_en = '60 min', price_all = 5200 where id = 'relax';
update plans set name = '60 min • masazh për qarkullimin limfatik', tagline = 'drenazh limfatik', rhythm = '60 min', rhythm_en = '60 min', price_all = 6000 where id = 'lymph';
update plans set name = '45 min • masazh anticelulit dhe tonifikues', tagline = 'masazh anticelulit dhe tonifikues', tagline_en = 'anti-cellulite and toning massage', rhythm = '45 min', rhythm_en = '45 min', price_all = 6000 where id = 'sculpt';
update plans set name = '60 min • masazh i thellë muskulor', rhythm = '60 min', rhythm_en = '60 min', price_all = 6000 where id = 'deep';
update plans set name = '40 min • masazh për qafën, shpatullat dhe kokën', tagline = 'masazh për qafën, shpatullat dhe kokën', tagline_en = 'neck, shoulders and head massage', rhythm = '40 min', rhythm_en = '40 min', price_all = 4500 where id = 'neck';

-- No longer on the list: archived, never deleted.
update plans set archived = true, featured = false where id = 'signature';

-- New treatments and the drainage / anti-cellulite series, shaped like 'relax'.
insert into plans (id, name, price_all, blurb, featured, sort, archived, tagline, rhythm, tagline_en, rhythm_en, blurb_en, kind, validity_days, bookable)
select v.id, v.name, v.price, null, false, r.sort + v.dsort, false, v.tagline, v.rhythm, v.tagline_en, v.rhythm, null, r.kind, r.validity_days, r.bookable
from plans r, (values
  ('face-lift', '20 min • masazh lifting i fytyrës', 3000, 'masazh lifting i fytyrës', 'face lifting massage', '20 min', 1, 0),
  ('relax-face', '60 min • masazh i plotë relaksues dhe çlodhës + masazh lifting i fytyrës dhuratë', 7500, 'masazh i plotë relaksues + lifting i fytyrës dhuratë', 'full relaxing massage + face lifting as a gift', '60 min', 2, 0),
  ('series-5', '5 seanca · drenazh limfatik ose anticelulit', 17500, '3,500 L për seancë', '3,500 L per session', '5 seanca', 10, 0),
  ('series-7', '7 seanca · drenazh limfatik ose anticelulit', 22400, '3,200 L për seancë', '3,200 L per session', '7 seanca', 11, 0),
  ('series-10', '10 seanca · drenazh limfatik ose anticelulit', 25000, '2,500 L për seancë', '2,500 L per session', '10 seanca', 12, 0)
) as v(id, name, price, tagline, tagline_en, rhythm, dsort, validity)
where r.id = 'relax'
on conflict (id) do update set name = excluded.name, price_all = excluded.price_all, tagline = excluded.tagline, tagline_en = excluded.tagline_en, rhythm = excluded.rhythm, rhythm_en = excluded.rhythm_en, archived = false;

delete from plan_allowances where plan_id in ('face-lift', 'relax-face', 'series-5', 'series-7', 'series-10');
insert into plan_allowances (plan_id, class_type_ids, limit_count, period, sort)
select v.id, '{spa}', v.n, 'month', 0
from (values ('face-lift', 1), ('relax-face', 1), ('series-5', 5), ('series-7', 7), ('series-10', 10)) as v(id, n)
where exists (select 1 from plans p where p.id = v.id);
`;

let applied = null;

export function ensureCatalogue(pool) {
  if (!applied) applied = apply(pool).catch(function (e) { applied = null; throw e; });
  return applied;
}

async function apply(pool) {
  const client = await pool.connect();
  try {
    const at = await client.query(
      "select value from settings where key = 'catalogue_version'"
    ).then(r => r.rows[0] && r.rows[0].value, () => null);
    if (at === VERSION) return;

    await client.query('begin');
    /* A database that has never been touched gets the little it needs. One
       that has is the studio's: nothing is written to it but the undo. */
    if (!at) {
      await client.query(BOOTSTRAP);
      await adminCode(client);
    } else if (at === '2026-10-11a') {
      await undoA(client);
    }
    /* Before 2026-10-12c a database had no offers; it gets the launch three
       once. Comparing versions as strings works because they are dates. */
    if (!at || at < '2026-10-12c') await client.query(LAUNCH_OFFERS);
    if (at && at < '2026-12-14a') await client.query(SPA_PRICES_2026_12);
    await client.query(
      `insert into settings (key, value) values ('catalogue_version', $1)
       on conflict (key) do update set value = excluded.value`, [VERSION]);
    await client.query('commit');
    console.log('database prepared: ' + VERSION + (at ? ' (was ' + at + ')' : ' (new database)'));
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
