import { expect, test, type APIRequestContext } from "@playwright/test";

import { addDays, todayKey } from "./support/dates";
import { count, db } from "./support/db";
import { readRun, STATE } from "./support/fixtures";

const CSRF = { "X-Requested-With": "fetch" };
const DHUHA = "habit-shalat-dhuha";

/** Removes every personal habit of a user (their checks first: a program with activities is RESTRICTed). */
async function clearHabits(userId: string) {
  await db().query(
    `DELETE FROM activities WHERE program_id IN (SELECT id FROM programs WHERE owner_user_id = $1)`,
    [userId],
  );
  await db().query(`DELETE FROM programs WHERE owner_user_id = $1`, [userId]);
}

async function createHabit(request: APIRequestContext, name: string, scheduleDays: number[] = []) {
  const res = await request.post("/api/me/habits", {
    headers: CSRF,
    data: { name, icon: "sun", color: "amber", scheduleDays, description: "" },
  });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).habit as { id: string; slug: string };
}

function checksOn(programId: string, date: string) {
  return count(
    `SELECT count(*) AS n FROM activities WHERE program_id = $1 AND date = $2::date AND status = 'HADIR'`,
    [programId, date],
  );
}

test.describe.serial("Habit pribadi — anggota", () => {
  test.use({ storageState: STATE.member });
  test.beforeEach(() => clearHabits(readRun().member.id));
  test.afterAll(() => clearHabits(readRun().member.id));

  test("tambah dari template, centang dan batal centang di beranda", async ({ page }) => {
    await page.goto("/dashboard");
    const section = page.getByRole("region", { name: "Habit pribadi" });
    await expect(section.getByText("Bangun kebiasaan baik Anda sendiri")).toBeVisible();

    await section.getByRole("button", { name: "Shalat Dhuha" }).click();
    const dialog = page.getByRole("dialog", { name: "Habit baru" });
    await expect(dialog.getByLabel("Nama habit")).toHaveValue("Shalat Dhuha");
    await dialog.getByRole("button", { name: "Simpan" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Habit ditambahkan" })).toBeVisible();

    const check = section.getByRole("checkbox", { name: "Shalat Dhuha hari ini" });
    await expect(check).toHaveAttribute("aria-checked", "false");
    await check.click();
    await expect(check).toHaveAttribute("aria-checked", "true");
    await expect(
      section.getByRole("img", { name: "1 dari 1 habit hari ini selesai" }),
    ).toBeVisible();
    await expect(
      page.getByRole("status").filter({ hasText: "semua habit hari ini selesai" }),
    ).toBeVisible();

    const { rows } = await db().query<{ id: string; kind: string; group_id: string | null }>(
      `SELECT id, kind, group_id FROM programs WHERE owner_user_id = $1 AND slug = $2`,
      [readRun().member.id, DHUHA],
    );
    expect(rows[0]).toMatchObject({ kind: "HABIT", group_id: null });
    await expect.poll(() => checksOn(rows[0].id, todayKey())).toBe(1);

    await check.click();
    await expect(check).toHaveAttribute("aria-checked", "false");
    await expect.poll(() => checksOn(rows[0].id, todayKey())).toBe(0);
  });

  test("statistik habit: persentase, rangkaian dan kalender", async ({ page }) => {
    const habit = await createHabit(page.request, "Shalat Dhuha");
    const tick = await page.request.put(`/api/me/habits/${habit.id}/days/${todayKey()}`, {
      headers: CSRF,
    });
    expect(tick.ok()).toBe(true);

    await page.goto(`/dashboard/stats?program=${habit.slug}`);
    await expect(page.getByRole("img", { name: "Persentase selesai: 100%" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kalender" })).toBeVisible();
    await page.goto(`/dashboard/history?program=${habit.slug}`);
    await expect(page.getByText("Selesai", { exact: true }).first()).toBeVisible();
  });

  test("aturan hari: kemarin boleh, lebih lama ditolak; maksimal 10 habit aktif", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "aturan API: dijalankan sekali");
    const habit = await createHabit(page.request, "Olahraga");
    const today = todayKey();
    const put = (date: string) =>
      page.request.put(`/api/me/habits/${habit.id}/days/${date}`, { headers: CSRF });

    // Created today: yesterday is before the habit existed.
    expect((await put(addDays(today, -1))).status()).toBe(409);
    await db().query(`UPDATE programs SET created_at = now() - interval '7 days' WHERE id = $1`, [
      habit.id,
    ]);
    expect((await put(addDays(today, -1))).status()).toBe(200);
    expect((await put(addDays(today, -1))).status()).toBe(200); // idempotent
    expect(await checksOn(habit.id, addDays(today, -1))).toBe(1);
    const old = await put(addDays(today, -2));
    expect(old.status()).toBe(409);
    expect((await old.json()).code).toBe("DAY_CLOSED");
    expect((await put(addDays(today, 1))).status()).toBe(409);

    for (let i = 2; i <= 10; i++) await createHabit(page.request, `Habit ${i}`);
    const eleventh = await page.request.post("/api/me/habits", {
      headers: CSRF,
      data: { name: "Habit 11", icon: "sun", color: "amber", scheduleDays: [] },
    });
    expect(eleventh.status()).toBe(409);
    expect((await eleventh.json()).code).toBe("HABIT_LIMIT");

    // With history it cannot be deleted, only archived (which frees a slot).
    const del = await page.request.delete(`/api/me/habits/${habit.id}`, { headers: CSRF });
    expect((await del.json()).code).toBe("HAS_HISTORY");
    const archive = await page.request.patch(`/api/me/habits/${habit.id}/active`, {
      headers: CSRF,
      data: { active: false },
    });
    expect(archive.ok()).toBe(true);
    expect((await put(today)).status()).toBe(409); // archived: closed
    await createHabit(page.request, "Habit 11");
  });

  test("privat: admin dan super user tidak melihat atau mengubah habit anggota", async ({
    page,
    browser,
  }) => {
    const run = readRun();
    const habit = await createHabit(page.request, "Rahasia pribadi");

    for (const state of [STATE.admin, STATE.superUser]) {
      const context = await browser.newContext({ storageState: state });
      const request = context.request;
      const programs = await (await request.get("/api/admin/programs")).json();
      expect(JSON.stringify(programs)).not.toContain(habit.id);
      const detail = await (await request.get(`/api/admin/members/${run.member.id}`)).json();
      expect(JSON.stringify(detail)).not.toContain(habit.id);

      const tick = await request.put(`/api/me/habits/${habit.id}/days/${todayKey()}`, {
        headers: CSRF,
      });
      expect(tick.status()).toBe(404);
      const edit = await request.put(`/api/admin/programs/${habit.id}`, {
        headers: CSRF,
        data: { name: "Diubah admin", scheduleDays: [] },
      });
      expect(edit.status()).toBe(404);
      const report = await request.post("/api/activities", {
        headers: CSRF,
        data: { programId: habit.id, status: "JAMAAH" },
      });
      expect(report.status()).toBe(409);
      await context.close();
    }

    const own = await (await page.request.get("/api/me/overview")).json();
    expect(
      own.programs.some((p: { id: string; personal: boolean }) => p.id === habit.id && p.personal),
    ).toBe(true);
  });

  test("halaman Habit Saya: arsipkan menyembunyikan dari beranda", async ({ page }) => {
    await createHabit(page.request, "Tilawah pagi");
    await page.goto("/dashboard/habits");
    await expect(page.getByRole("heading", { name: "Habit Saya", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Arsipkan Tilawah pagi" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Habit diarsipkan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Arsip" })).toContainText("Tilawah pagi");

    await page.goto("/dashboard");
    await expect(
      page.getByRole("region", { name: "Habit pribadi" }).getByText("Tilawah pagi"),
    ).toHaveCount(0);
  });
});

test.describe("Habit pribadi — tanpa grup", () => {
  test.use({ storageState: STATE.loner });
  test.afterEach(() => clearHabits(readRun().loner.id));

  test("beranda menampilkan gabung grup dan habit pribadi", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Gabung ke grup" })).toBeVisible();
    const habit = await createHabit(page.request, "Dzikir pagi");
    await page.reload();
    const check = page.getByRole("checkbox", { name: "Dzikir pagi hari ini" });
    await check.click();
    await expect(check).toHaveAttribute("aria-checked", "true");
    await expect.poll(() => checksOn(habit.id, todayKey())).toBe(1);
  });
});
