-- Seeds master data only — the default programs of each group.
-- Users and groups are never seeded: users are created on first Google sign-in, groups by a super user.
--
-- Idempotent: safe to run on every deploy (the app's `migrate` command runs it after the migrations).
-- Only groups without any program get the defaults; programs admins already have (and their edits)
-- are never touched. New groups created in the app get the same defaults from
-- backend/src/HabitAssic.Api/Features/Groups/DefaultPrograms.cs — keep both in sync.

INSERT INTO "programs" ("id", "group_id", "slug", "name", "description", "active", "kind", "schedule_days", "updated_at")
SELECT gen_random_uuid(), g."id", d."slug", d."name", d."description", true, d."kind"::"ProgramKind", d."schedule_days", CURRENT_TIMESTAMP
FROM "groups" g
CROSS JOIN (VALUES
  ('subuh-berjamaah', 'Subuh Berjamaah',
   'Laporan harian pelaksanaan Shalat Subuh — berjamaah di masjid atau sendiri.',
   'SHALAT', '{}'::integer[], 1),
  -- Tadarus: Senin (ISO 1) — admins can change it in Kelola Program.
  ('tadarus-quran', 'Tadarus Qur''an',
   'Tadarus bersama setiap pekan. Catat surah dan ayat yang sudah Anda baca.',
   'TADARUS', '{1}'::integer[], 2)
) AS d("slug", "name", "description", "kind", "schedule_days", "position")
WHERE NOT EXISTS (SELECT 1 FROM "programs" p WHERE p."group_id" = g."id")
ORDER BY g."id", d."position";
