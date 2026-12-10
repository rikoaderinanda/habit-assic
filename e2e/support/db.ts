/** Direct database access for fixtures and assertions ("is it really stored?"). */
import pg from "pg";

import { databaseUrl } from "./env";
import { readRun } from "./fixtures";

// DATE columns as "YYYY-MM-DD" strings, never shifted by the machine's time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

let pool: pg.Pool | undefined;

export function db(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: databaseUrl(), max: 2, allowExitOnIdle: true });
  return pool;
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

export async function count(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await db().query<{ n: string }>(sql, params);
  return Number(rows[0].n);
}

export async function activitiesOn(userId: string, date: string) {
  const { rows } = await db().query<{ status: string; notes: string | null; date: string }>(
    `SELECT a.status, a.notes, a.date
       FROM activities a JOIN programs p ON p.id = a.program_id
      WHERE a.user_id = $1 AND a.date = $2::date AND p.slug = 'subuh-berjamaah' AND p.group_id = $3`,
    [userId, date, readRun().group.id],
  );
  return rows;
}

export function logCount(userId: string, action: string): Promise<number> {
  return count(`SELECT count(*) AS n FROM logs WHERE user_id = $1 AND action = $2::"LogAction"`, [
    userId,
    action,
  ]);
}

export async function userRow(userId: string) {
  const { rows } = await db().query<{ role: string; is_active: boolean; group_id: string | null }>(
    `SELECT role, is_active, group_id FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0];
}

export async function programActive(slug: string): Promise<boolean | undefined> {
  const { rows } = await db().query<{ active: boolean }>(
    `SELECT active FROM programs WHERE slug = $1 AND group_id = $2`,
    [slug, readRun().group.id],
  );
  return rows[0]?.active;
}
