/**
 * E2E fixture data. Every user's e-mail starts with the run tag (and ends in @test.local, which no
 * Google account can have), so teardown removes exactly what setup created without touching real
 * users in the same database.
 */
import fs from "node:fs";
import path from "node:path";

import { addDays } from "./dates";
import { AUTH_DIR } from "./env";

export const RUN_FILE = path.join(AUTH_DIR, "run.json");
export const STATE = {
  member: path.join(AUTH_DIR, "member.json"),
  admin: path.join(AUTH_DIR, "admin.json"),
  target: path.join(AUTH_DIR, "target.json"),
  superUser: path.join(AUTH_DIR, "super.json"),
  loner: path.join(AUTH_DIR, "loner.json"),
};
export const FILLER_COUNT = 21;
export const PROGRAM_SLUG = "subuh-berjamaah";

export type FixtureUser = { id: string; name: string; email: string };

export type FixtureGroup = { id: string; name: string; inviteCode: string };

export type RunInfo = {
  tag: string;
  /** The run's own group (with its own default programs): every fixture user except `loner`. */
  group: FixtureGroup;
  superUser: FixtureUser;
  /** Signed in, but in no group yet (joins with the invite code). */
  loner: FixtureUser;
  member: FixtureUser;
  admin: FixtureUser;
  target: FixtureUser;
  /** Monitored users matching a search for `tag` (member + target + fillers; role USER only). */
  taggedMembers: number;
};

export function readRun(): RunInfo {
  return JSON.parse(fs.readFileSync(RUN_FILE, "utf8")) as RunInfo;
}

/**
 * Deterministic history for the past 13 days (today excluded): every 5th day missed, every 4th
 * reported day SENDIRI, the rest JAMAAH.
 */
export function historyPattern(
  today: string,
): Array<{ date: string; status: "JAMAAH" | "SENDIRI" }> {
  const out: Array<{ date: string; status: "JAMAAH" | "SENDIRI" }> = [];
  for (let i = 13; i >= 1; i--) {
    if (i % 5 === 4) continue;
    out.push({ date: addDays(today, -i), status: i % 4 === 3 ? "SENDIRI" : "JAMAAH" });
  }
  return out;
}
