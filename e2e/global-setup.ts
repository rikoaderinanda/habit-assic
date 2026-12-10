/** Creates tagged fixture users + history and their session cookies (storage states). */
import fs from "node:fs";

import { addDays, todayKey } from "./support/dates";
import { closeDb, db } from "./support/db";
import { AUTH_DIR } from "./support/env";
import {
  FILLER_COUNT,
  PROGRAM_SLUG,
  RUN_FILE,
  STATE,
  historyPattern,
  type FixtureUser,
  type RunInfo,
} from "./support/fixtures";
import { mintSessions, storageState } from "./support/session";

export default async function globalSetup() {
  const tag = `e2e${Date.now().toString(36)}`;
  const today = todayKey();
  // Joined 45 days ago (00:00 WIB), so the previous month is always reachable in month navigation.
  const joinedAt = `${addDays(today, -45)}T00:00:00+07:00`;

  try {
    const { rows: programs } = await db().query<{ id: string; active: boolean }>(
      `SELECT id, active FROM programs WHERE slug = $1`,
      [PROGRAM_SLUG],
    );
    if (!programs[0]?.active) {
      throw new Error(
        `E2E needs the seeded, active "${PROGRAM_SLUG}" program (npm run db:deploy && npm run db:seed).`,
      );
    }
    const programId = programs[0].id;

    // Leftovers of an interrupted earlier run (only @test.local users and e2e* programs).
    await removeTagged("e2e");

    const create = async (suffix: string, name: string, role: "USER" | "ADMIN" = "USER") => {
      const { rows } = await db().query<FixtureUser>(
        `INSERT INTO users (id, email, name, role, email_verified, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3::"Role", now(), $4, now())
         RETURNING id, name, email`,
        [`${tag}-${suffix}@test.local`, name, role, joinedAt],
      );
      return rows[0];
    };

    const member = await create("member", `Anggota ${tag}`);
    const admin = await create("admin", `Pengurus ${tag}`, "ADMIN");
    const target = await create("target", `Target ${tag}`);
    for (let i = 0; i < FILLER_COUNT; i++) {
      await create(
        `filler${String(i).padStart(2, "0")}`,
        `Pengisi ${tag} ${String(i).padStart(2, "0")}`,
      );
    }

    for (const user of [member, target]) {
      for (const { date, status } of historyPattern(today)) {
        await db().query(
          `INSERT INTO activities (id, user_id, program_id, date, status, created_at, updated_at)
           VALUES (gen_random_uuid(), $1, $2, $3::date, $4::"ActivityStatus", $5, now())`,
          [user.id, programId, date, status, `${date}T04:40:00+07:00`],
        );
      }
    }

    const sessions = mintSessions([member.id, admin.id, target.id]);
    const run: RunInfo = { tag, member, admin, target, taggedMembers: 3 + FILLER_COUNT };

    fs.mkdirSync(AUTH_DIR, { recursive: true });
    fs.writeFileSync(RUN_FILE, JSON.stringify(run, null, 2));
    fs.writeFileSync(STATE.member, JSON.stringify(storageState(sessions[member.id])));
    fs.writeFileSync(STATE.admin, JSON.stringify(storageState(sessions[admin.id])));
    fs.writeFileSync(STATE.target, JSON.stringify(storageState(sessions[target.id])));
  } catch (error) {
    await removeTagged(tag).catch(() => {});
    throw error;
  } finally {
    await closeDb();
  }
}

/** Deletes fixture users (activities cascade) and programs whose e-mail/slug starts with `prefix`. */
export async function removeTagged(prefix: string) {
  const users = `SELECT id FROM users WHERE email LIKE $1 || '%@test.local'`;
  await db().query(`DELETE FROM logs WHERE user_id IN (${users})`, [prefix]);
  await db().query(`DELETE FROM users WHERE id IN (${users})`, [prefix]);
  await db().query(
    `DELETE FROM programs p
      WHERE p.slug LIKE $1 || '%' AND p.slug ~ '^e2e[0-9a-z]+-'
        AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.program_id = p.id)`,
    [prefix],
  );
}
