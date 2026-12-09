-- Seeds master data only — the programs members can report on.
-- Users are never seeded: they are created on first Google sign-in.
--
-- Idempotent: safe to run on every deploy (npm run db:seed). Existing programs keep any
-- edits admins made in the app — only missing programs (by slug) are created.

INSERT INTO "programs" ("id", "slug", "name", "description", "active", "kind", "schedule_days", "updated_at")
VALUES
  (gen_random_uuid(), 'subuh-berjamaah', 'Subuh Berjamaah',
   'Laporan harian pelaksanaan Shalat Subuh — berjamaah di masjid atau sendiri.',
   true, 'SHALAT', '{}', CURRENT_TIMESTAMP),
  -- Tadarus: Senin (ISO 1) — admins can change it in Kelola Program.
  (gen_random_uuid(), 'tadarus-quran', 'Tadarus Qur''an',
   'Tadarus bersama setiap pekan. Catat surah dan ayat yang sudah Anda baca.',
   true, 'TADARUS', '{1}', CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;
