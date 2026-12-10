-- Groups, part 2: every member and every program belongs to a group.
-- A member is in at most one group (joins with the group's invite code); programs are per group.
-- Existing data moves into one initial group "Asrama", and the current admins become SUPER_USER.

-- CreateTable
CREATE TABLE "groups" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "invite_code" VARCHAR(16) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "groups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "groups_invite_code_key" ON "groups"("invite_code");

-- Same policy as the other tables: no access through the PostgREST/anon roles, only the owner role.
ALTER TABLE "groups" ENABLE ROW LEVEL SECURITY;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "group_id" UUID;

-- AlterTable
ALTER TABLE "programs" ADD COLUMN "group_id" UUID;

-- Data: one initial group for the existing members and programs (none on a fresh database).
-- Invite code "XXXX-XXXX" (hex); admins can generate a new one in the app.
INSERT INTO "groups" ("id", "name", "invite_code", "updated_at")
SELECT gen_random_uuid(), 'Asrama',
       upper(substr(md5(gen_random_uuid()::text), 1, 4) || '-' || substr(md5(gen_random_uuid()::text), 1, 4)),
       CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "users") OR EXISTS (SELECT 1 FROM "programs");

UPDATE "users" SET "group_id" = (SELECT "id" FROM "groups" LIMIT 1);
UPDATE "programs" SET "group_id" = (SELECT "id" FROM "groups" LIMIT 1);
UPDATE "users" SET "role" = 'SUPER_USER' WHERE "role" = 'ADMIN';

-- Every program belongs to a group.
ALTER TABLE "programs" ALTER COLUMN "group_id" SET NOT NULL;

-- Slugs are unique per group (each group has its own "subuh-berjamaah"), no longer globally.
DROP INDEX "programs_slug_key";

-- CreateIndex
CREATE UNIQUE INDEX "programs_group_id_slug_key" ON "programs"("group_id", "slug");

-- CreateIndex
CREATE INDEX "users_group_id_idx" ON "users"("group_id");

-- AddForeignKey: leaving/removing a group keeps the user (group_id becomes NULL).
ALTER TABLE "users" ADD CONSTRAINT "users_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: groups with programs are deactivated, never deleted.
ALTER TABLE "programs" ADD CONSTRAINT "programs_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
