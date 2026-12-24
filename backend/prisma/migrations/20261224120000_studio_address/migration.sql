-- The studio's street: Rruga Petro Korcari, not Rruga Anton Lufi.
ALTER TABLE "studio_settings" ALTER COLUMN "address" SET DEFAULT 'Rruga Petro Korcari, Komuna e Parisit, Tiranë';
UPDATE "studio_settings" SET "address" = replace("address", 'Anton Lufi', 'Petro Korcari') WHERE "address" LIKE '%Anton Lufi%';
