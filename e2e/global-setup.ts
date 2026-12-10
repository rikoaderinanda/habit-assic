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
  type FixtureGroup,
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
    // Leftovers of an interrupted earlier run (only @test.local users and e2e* groups/programs).
    await removeTagged("e2e");

    // The run's own group, with the same default programs every new group gets (seed.sql).
    const inviteCode = `${tag.slice(-4).toUpperCase().padStart(4, "Z")}-E2EX`;
    const { rows: groups } = await db().query<FixtureGroup>(
      `INSERT INTO groups (id, name, invite_code, updated_at)
       VALUES (gen_random_uuid(), $1, $2, now())
       RETURNING id, name, invite_code AS "inviteCode"`,
      [`${tag} Grup Uji`, inviteCode],
    );
    const group = groups[0];
    await db().query(
      `INSERT INTO programs (id, group_id, name, slug, description, active, kind, schedule_days, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, 'Subuh Berjamaah', $2, NULL, true, 'SHALAT', '{}', now(), now()),
              (gen_random_uuid(), $1, 'Tadarus Qur''an', 'tadarus-quran', NULL, true, 'TADARUS', '{1}', now() + interval '1 ms', now())`,
      [group.id, PROGRAM_SLUG],
    );
    const { rows: programs } = await db().query<{ id: string }>(
      `SELECT id FROM programs WHERE slug = $1 AND group_id = $2`,
      [PROGRAM_SLUG, group.id],
    );
    const programId = programs[0].id;

    const create = async (
      suffix: string,
      name: string,
      role: "USER" | "ADMIN" | "SUPER_USER" = "USER",
      groupId: string | null = group.id,
    ) => {
      const { rows } = await db().query<FixtureUser>(
        `INSERT INTO users (id, email, name, role, group_id, email_verified, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3::"Role", $4, now(), $5, now())
         RETURNING id, name, email`,
        [`${tag}-${suffix}@test.local`, name, role, groupId, joinedAt],
      );
      return rows[0];
    };

    const member = await create("member", `Anggota ${tag}`);
    const admin = await create("admin", `Pengurus ${tag}`, "ADMIN");
    const target = await create("target", `Target ${tag}`);
    const superUser = await create("super", `Super ${tag}`, "SUPER_USER");
    const loner = await create("loner", `Baru ${tag}`, "USER", null);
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

    const sessions = mintSessions([member.id, admin.id, target.id, superUser.id, loner.id]);
    const run: RunInfo = {
      tag,
      group,
      member,
      admin,
      target,
      superUser,
      loner,
      // A search for the tag in the group's monitoring: member + target + fillers (admins and super
      // users are not monitored).
      taggedMembers: 2 + FILLER_COUNT,
    };

    fs.mkdirSync(AUTH_DIR, { recursive: true });
    fs.writeFileSync(RUN_FILE, JSON.stringify(run, null, 2));
    fs.writeFileSync(STATE.member, JSON.stringify(storageState(sessions[member.id])));
    fs.writeFileSync(STATE.admin, JSON.stringify(storageState(sessions[admin.id])));
    fs.writeFileSync(STATE.target, JSON.stringify(storageState(sessions[target.id])));
    fs.writeFileSync(STATE.superUser, JSON.stringify(storageState(sessions[superUser.id])));
    fs.writeFileSync(STATE.loner, JSON.stringify(storageState(sessions[loner.id])));
  } catch (error) {
    await removeTagged(tag).catch(() => {});
    throw error;
  } finally {
    await closeDb();
  }
}

/**
 * Deletes fixture users (activities cascade), the run's groups (with their programs) and e2e
 * programs whose e-mail / group name / slug starts with `prefix`.
 */
export async function removeTagged(prefix: string) {
  const users = `SELECT id FROM users WHERE email LIKE $1 || '%@test.local'`;
  const groups = `SELECT id FROM groups WHERE name LIKE $1 || '%' AND name ~ '^e2e[0-9a-z]+ '`;
  await db().query(`DELETE FROM logs WHERE user_id IN (${users})`, [prefix]);
  // Activities first: personal habits go with their owner, and a program with activities is RESTRICTed.
  await db().query(`DELETE FROM activities WHERE user_id IN (${users})`, [prefix]);
  await db().query(`DELETE FROM users WHERE id IN (${users})`, [prefix]);
  await db().query(
    `DELETE FROM activities WHERE program_id IN (SELECT id FROM programs WHERE group_id IN (${groups}))`,
    [prefix],
  );
  await db().query(`DELETE FROM programs WHERE group_id IN (${groups})`, [prefix]);
  await db().query(`DELETE FROM groups WHERE id IN (${groups})`, [prefix]);
  await db().query(
    `DELETE FROM programs p
      WHERE p.slug LIKE $1 || '%' AND p.slug ~ '^e2e[0-9a-z]+-'
        AND NOT EXISTS (SELECT 1 FROM activities a WHERE a.program_id = p.id)`,
    [prefix],
  );
}
