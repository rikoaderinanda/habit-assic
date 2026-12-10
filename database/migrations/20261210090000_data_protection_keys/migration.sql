-- Session-cookie key ring (ASP.NET Core Data Protection), shared by every app instance.
-- CreateTable
CREATE TABLE "data_protection_keys" (
    "id" SERIAL NOT NULL,
    "friendly_name" TEXT,
    "xml" TEXT,

    CONSTRAINT "data_protection_keys_pkey" PRIMARY KEY ("id")
);

-- Same hardening as the other tables (see 20260927074034_security_hardening): no access for
-- PostgREST-style roles; the app connects as the table owner, which bypasses RLS.
ALTER TABLE "data_protection_keys" ENABLE ROW LEVEL SECURITY;
