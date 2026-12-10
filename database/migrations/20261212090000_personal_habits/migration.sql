-- Personal habits: a member's own programs, next to the group's.
-- A program belongs to exactly one of: a group (group_id) or one member (owner_user_id).
-- Personal programs are private: every group/monitoring query filters on group_id, so they never show there.
-- No data changes: existing programs keep their group.

-- AlterEnum (the new value is not used in this migration, so it may be added inside its transaction)
ALTER TYPE "ProgramKind" ADD VALUE 'HABIT';

-- AlterTable
ALTER TABLE "programs" ADD COLUMN "owner_user_id" UUID;
ALTER TABLE "programs" ADD COLUMN "icon" VARCHAR(32);
ALTER TABLE "programs" ADD COLUMN "color" VARCHAR(16);
ALTER TABLE "programs" ALTER COLUMN "group_id" DROP NOT NULL;

-- Exactly one owner: a group or a member.
ALTER TABLE "programs" ADD CONSTRAINT "programs_owner_check"
    CHECK (("group_id" IS NULL) <> ("owner_user_id" IS NULL));

-- Slugs are unique per member for personal programs (per group for group programs, as before).
CREATE UNIQUE INDEX "programs_owner_user_id_slug_key" ON "programs"("owner_user_id", "slug")
    WHERE "owner_user_id" IS NOT NULL;

-- AddForeignKey: a member's personal programs go with the member.
ALTER TABLE "programs" ADD CONSTRAINT "programs_owner_user_id_fkey" FOREIGN KEY ("owner_user_id")
    REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
