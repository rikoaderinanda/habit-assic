/**
 * Sign-in for tests. Google OAuth cannot be automated safely, and the API has no test-only login
 * endpoint, so we mint the exact cookie the API issues after a successful Google login
 * (backend/tests/HabitAssic.TestSession, same Data Protection key ring as the API under test).
 * The OAuth redirect itself is covered by auth.spec.ts; the real Google round trip is a manual check.
 */
import { execFileSync } from "node:child_process";

import { BASE_URL, KEYS_DIR, MINTER_PROJECT, SESSION_COOKIE } from "./env";

export function mintSessions(userIds: string[]): Record<string, string> {
  const output = execFileSync(
    "dotnet",
    ["run", "--project", MINTER_PROJECT, "--", "mint", KEYS_DIR, ...userIds],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  const line = output.split(/\r?\n/).find((l) => l.startsWith("E2E-SESSION "));
  if (!line) throw new Error(`Session minter printed no cookies:\n${output}`);
  return JSON.parse(line.slice("E2E-SESSION ".length)) as Record<string, string>;
}

/** Playwright storage state holding one session cookie. */
export function storageState(cookie: string) {
  return {
    cookies: [
      {
        name: SESSION_COOKIE,
        value: cookie,
        domain: new URL(BASE_URL).hostname,
        path: "/",
        expires: -1,
        httpOnly: true,
        secure: false,
        sameSite: "Lax" as const,
      },
    ],
    origins: [],
  };
}
