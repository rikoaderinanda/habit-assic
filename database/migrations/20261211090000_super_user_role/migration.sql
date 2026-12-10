-- Groups, part 1: new enum values only.
-- PostgreSQL does not allow a value added with ALTER TYPE … ADD VALUE to be used in the same transaction,
-- and every migration runs in one transaction, so the data changes that use them are in the next migration.

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'SUPER_USER';

-- AlterEnum
ALTER TYPE "LogAction" ADD VALUE 'GROUP_CREATE';
ALTER TYPE "LogAction" ADD VALUE 'GROUP_UPDATE';
ALTER TYPE "LogAction" ADD VALUE 'GROUP_JOIN';
ALTER TYPE "LogAction" ADD VALUE 'GROUP_MEMBER_CHANGE';
