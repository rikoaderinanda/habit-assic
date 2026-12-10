import fs from "node:fs";

import { removeTagged } from "./global-setup";
import { closeDb } from "./support/db";
import { AUTH_DIR } from "./support/env";
import { readRun } from "./support/fixtures";

/** Removes everything global setup created (and anything the specs created with the run tag). */
export default async function globalTeardown() {
  let tag: string;
  try {
    tag = readRun().tag;
  } catch {
    return; // setup never finished (it cleans up after itself)
  }
  try {
    await removeTagged(tag);
  } finally {
    await closeDb();
    fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  }
}
