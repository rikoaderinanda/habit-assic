/**
 * Paths and settings shared by the Playwright config, global setup/teardown and specs.
 *
 * The E2E suite writes and deletes rows, so it only talks to the database named in
 * E2E_DATABASE_URL — never to DATABASE_URL from .env — and refuses non-local hosts unless
 * E2E_ALLOW_REMOTE_DB=1.
 */
import path from "node:path";

export const E2E_DIR = path.resolve(__dirname, "..");
export const REPO_ROOT = path.resolve(E2E_DIR, "..");

export const PORT = Number(process.env.E2E_PORT ?? 5180);
export const BASE_URL = `http://localhost:${PORT}`;

/** Data Protection key ring shared by the API under test and the session minter (kept between runs). */
export const KEYS_DIR = path.join(E2E_DIR, ".keys");
/** Per-run fixture info and storage states (removed by global teardown). */
export const AUTH_DIR = path.join(E2E_DIR, ".auth");

export const API_PROJECT = path.join(REPO_ROOT, "backend", "src", "HabitAssic.Api");
export const MINTER_PROJECT = path.join(REPO_ROOT, "backend", "tests", "HabitAssic.TestSession");

/** Same values as the API (AuthSetup cookie name, APP_TIMEZONE). */
export const SESSION_COOKIE = "habit.session";
export const TIME_ZONE = "Asia/Jakarta";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function databaseUrl(): string {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    throw new Error(
      "E2E_DATABASE_URL is required, e.g. postgresql://postgres:postgres@localhost:55432/postgres " +
        "(migrated + seeded local database; see docs/TESTING.md).",
    );
  }
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("E2E_DATABASE_URL must be a postgresql:// URL.");
  }
  if (!LOCAL_HOSTS.has(host) && process.env.E2E_ALLOW_REMOTE_DB !== "1") {
    throw new Error(
      `E2E_DATABASE_URL points at "${host}". E2E tests write test data: use a local database, ` +
        "or set E2E_ALLOW_REMOTE_DB=1 if you are sure.",
    );
  }
  return url;
}
