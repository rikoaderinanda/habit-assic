import { expect, test } from "@playwright/test";

import { count, db, logCount, userRow } from "./support/db";
import { PROGRAM_SLUG, readRun, STATE } from "./support/fixtures";

/** The loner is shared by both projects (desktop, mobile): put them back outside any group. */
async function resetLoner() {
  await db().query(`UPDATE users SET group_id = NULL, role = 'USER' WHERE id = $1`, [
    readRun().loner.id,
  ]);
}

test.describe("Grup — anggota tanpa grup", () => {
  test.use({ storageState: STATE.loner });
  test.afterEach(resetLoner);

  test("API grup menolak sebelum bergabung (403 NO_GROUP), habit pribadi tetap terbuka", async ({
    page,
  }) => {
    for (const path of ["/api/home", "/api/programs/active", `/api/report/${PROGRAM_SLUG}`]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(403);
      expect((await res.json()).code, path).toBe("NO_GROUP");
    }
    const me = await (await page.request.get("/api/me")).json();
    expect(me.group).toBeNull();
    // Statistik & Riwayat and personal habits work without a group (no group programs listed).
    const overview = await page.request.get("/api/me/overview");
    expect(overview.ok()).toBe(true);
    expect((await overview.json()).programs.every((p: { personal: boolean }) => p.personal)).toBe(
      true,
    );
    expect((await page.request.get("/api/me/habits")).ok()).toBe(true);
  });

  test("kode salah ditolak, kode benar membuka beranda grup", async ({ page }) => {
    const run = readRun();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Gabung ke grup" })).toBeVisible();

    const input = page.getByLabel("Kode undangan");
    await input.fill("ZZZZ-ZZZZ");
    await page.getByRole("button", { name: "Gabung" }).click();
    await expect(page.getByText("Kode undangan tidak dikenal")).toBeVisible();
    expect((await userRow(run.loner.id)).group_id).toBeNull();

    // Typed loosely: lower case, without the dash.
    await input.fill(run.group.inviteCode.toLowerCase().replace("-", ""));
    await page.getByRole("button", { name: "Gabung" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: `Selamat bergabung di ${run.group.name}.` }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Assalamu'alaikum");
    await expect(page.getByRole("heading", { name: "Belum lapor hari ini" })).toBeVisible();

    const row = await userRow(run.loner.id);
    expect(row.group_id).toBe(run.group.id);
    expect(row.role).toBe("USER");
    expect(await logCount(run.loner.id, "GROUP_JOIN")).toBeGreaterThanOrEqual(1);

    // A second join is refused: changing groups is the super user's job.
    const again = await page.request.post("/api/me/join", {
      headers: { "X-Requested-With": "fetch" },
      data: { code: run.group.inviteCode },
    });
    expect(again.status()).toBe(409);
  });
});

test.describe("Grup — admin grup", () => {
  test.use({ storageState: STATE.admin });

  test("hanya melihat grupnya sendiri beserta kode undangan", async ({ page }) => {
    const run = readRun();
    await page.goto("/admin/groups");
    await expect(page.getByRole("heading", { name: "Grup Saya" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: run.group.name })).toBeVisible();
    await expect(page.getByTestId("invite-code")).toHaveText(run.group.inviteCode);
    await expect(page.getByTestId("invite-code")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Grup baru" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Pilih grup yang dikelola" })).toHaveCount(0);
  });

  test("API grup/super user menolak admin", async ({ page }) => {
    const run = readRun();
    const headers = { "X-Requested-With": "fetch" };
    const create = await page.request.post("/api/admin/groups", { headers, data: { name: "X" } });
    expect(create.status()).toBe(403);
    const unassigned = await page.request.get("/api/admin/groups/unassigned");
    expect(unassigned.status()).toBe(403);

    // Members outside the admin's group do not exist for them.
    const other = await page.request.get(`/api/admin/members/${run.loner.id}`);
    expect(other.status()).toBe(404);

    // An admin cannot hand out (or touch) super user rights.
    const promote = await page.request.patch(`/api/admin/members/${run.target.id}/role`, {
      headers,
      data: { role: "SUPER_USER" },
    });
    expect(promote.status()).toBe(403);
    const demote = await page.request.patch(`/api/admin/members/${run.superUser.id}/role`, {
      headers,
      data: { role: "USER" },
    });
    expect(demote.status()).toBe(403);
    expect((await userRow(run.superUser.id)).role).toBe("SUPER_USER");
  });
});

test.describe.serial("Grup — super user", () => {
  test.use({ storageState: STATE.superUser });
  test.afterAll(resetLoner);

  test("buat grup baru: kode undangan dan program bawaan", async ({ page }, testInfo) => {
    const run = readRun();
    const name = `${run.tag} Grup ${testInfo.project.name}`;
    await page.goto("/admin/groups");
    await expect(page.getByRole("heading", { name: "Kelola Grup" })).toBeVisible();

    await page.getByRole("button", { name: "Grup baru" }).click();
    const dialog = page.getByRole("dialog", { name: "Grup baru" });
    await dialog.getByLabel("Nama grup").fill("ab");
    await dialog.getByRole("button", { name: "Buat grup" }).click();
    await expect(dialog.getByText("Nama minimal 3 karakter")).toBeVisible();
    await dialog.getByLabel("Nama grup").fill(name);
    await dialog.getByRole("button", { name: "Buat grup" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Grup berhasil dibuat." }),
    ).toBeVisible();

    const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
    await expect(card.getByTestId("invite-code")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(
      await count(
        `SELECT count(*) AS n FROM programs p JOIN groups g ON g.id = p.group_id
          WHERE g.name = $1 AND p.active AND p.slug IN ('subuh-berjamaah', 'tadarus-quran')`,
        [name],
      ),
    ).toBe(2);
    expect(await logCount(run.superUser.id, "GROUP_CREATE")).toBeGreaterThanOrEqual(1);
  });

  test("masukkan user tanpa grup ke grup baru", async ({ page }, testInfo) => {
    const run = readRun();
    const name = `${run.tag} Grup ${testInfo.project.name}`;
    await resetLoner();
    await page.goto("/admin/groups");

    const row = page.getByRole("listitem").filter({ hasText: run.loner.email });
    await row.getByRole("combobox").selectOption({ label: name });
    await row.getByRole("button", { name: "Masukkan" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: `Anggota dipindahkan ke ${name}.` }),
    ).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: run.loner.email })).toHaveCount(0);

    const { rows } = await db().query<{ name: string }>(
      `SELECT g.name FROM users u JOIN groups g ON g.id = u.group_id WHERE u.id = $1`,
      [run.loner.id],
    );
    expect(rows[0]?.name).toBe(name);
  });

  test("pemilih grup mengganti data admin yang ditampilkan", async ({ page }, testInfo) => {
    const run = readRun();
    const name = `${run.tag} Grup ${testInfo.project.name}`;
    await page.goto("/admin/members");
    const picker = page.getByRole("combobox", { name: "Pilih grup yang dikelola" });
    await expect(picker).toContainText(run.group.name); // own group first

    await picker.click();
    await page.getByRole("option", { name: new RegExp(name) }).click();
    await expect(picker).toContainText(name);
    // The new group's only member is the loner placed there in the previous test.
    await expect(page.locator("a:visible", { hasText: `Baru ${run.tag}` }).first()).toBeVisible();
    await expect(page.locator("a:visible", { hasText: `Anggota ${run.tag}` })).toHaveCount(0);

    // Keyboard: open, move to the own group (listed first, oldest) and pick it.
    await picker.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("listbox", { name: "Grup" })).toBeVisible();
    await page.getByRole("option", { name: new RegExp(run.group.name) }).hover();
    await page.keyboard.press("Enter");
    await expect(picker).toContainText(run.group.name);
    await expect(
      page.locator("a:visible", { hasText: `Anggota ${run.tag}` }).first(),
    ).toBeVisible();
  });

  test("nonaktifkan grup baru", async ({ page }, testInfo) => {
    const run = readRun();
    const name = `${run.tag} Grup ${testInfo.project.name}`;
    await page.goto("/admin/groups");
    const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
    await card.getByRole("switch", { name: `Grup ${name} aktif` }).click();
    await expect(page.getByRole("status").filter({ hasText: "Grup dinonaktifkan." })).toBeVisible();
    expect(
      await count(`SELECT count(*) AS n FROM groups WHERE name = $1 AND is_active`, [name]),
    ).toBe(0);
  });
});
