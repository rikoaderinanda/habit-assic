import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { formatMonth, monthsBetween, shortMonthLabel, todayKey } from "./support/dates";
import { activitiesOn, count, logCount } from "./support/db";
import { PROGRAM_SLUG, readRun, STATE } from "./support/fixtures";

test.use({ storageState: STATE.member });

type DayCell = { date: string; state: string };
type Overview = {
  view: { month: string };
  stats: {
    daysInMonth: number;
    effectiveDays: number;
    jamaah: number;
    sendiri: number;
    missed: number;
    percentage: number;
    days: DayCell[];
  };
};

const LISTED = new Set(["JAMAAH", "SENDIRI", "HADIR", "MISSED", "PENDING"]);

/** The numbers the API returns for the signed-in member (what the UI must show). */
async function overview(request: APIRequestContext): Promise<Overview> {
  const res = await request.get(`/api/me/overview?program=${PROGRAM_SLUG}`);
  expect(res.ok()).toBe(true);
  return res.json();
}

/** Value of a summary tile ("Total hari", "Berjamaah", …) on the Statistik page. */
async function tileValue(page: Page, label: string) {
  const tile = page
    .getByRole("region", { name: "Ringkasan bulan" })
    .locator("div.card", { has: page.getByText(label, { exact: true }) });
  return (await tile.locator("p.text-2xl").innerText()).trim();
}

test.describe("Anggota — beranda", () => {
  test("sapaan, kartu program hari ini dan ringkasan bulan", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Assalamu'alaikum, Anggota",
    );
    const today = page.getByRole("region", { name: "Hari ini", exact: true });
    await expect(today.getByRole("heading", { name: "Subuh Berjamaah" })).toBeVisible();
    await expect(page.getByRole("img", { name: /^Persentase berjamaah: \d+%$/ })).toBeVisible();
  });
});

test.describe.serial("Anggota — lapor Subuh", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "mengubah data: dijalankan sekali");
  });

  test("tombol di beranda membuka form bertanggal hari ini", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: "Isi Laporan Subuh Hari Ini" }).click();
    await expect(page).toHaveURL(/\/dashboard\/report\/subuh-berjamaah$/);
    await expect(page.getByRole("heading", { name: "Laporan Subuh Berjamaah" })).toBeVisible();
    await expect(page.getByText("Bagaimana Anda shalat Subuh hari ini?")).toBeVisible();
    await expect(page.getByText("Tanggal laporan otomatis hari ini")).toBeVisible();
  });

  test("tombol kirim baru aktif setelah memilih Berjamaah atau Sendiri", async ({ page }) => {
    await page.goto(`/dashboard/report/${PROGRAM_SLUG}`);
    const submit = page.getByRole("button", { name: "Kirim Laporan" });
    await expect(submit).toBeDisabled();
    await page.locator("label", { hasText: "Sendiri" }).click();
    await expect(page.getByRole("radio", { name: /Sendiri/ })).toBeChecked();
    await expect(submit).toBeEnabled();
  });

  test("server tidak terjangkau: pesan jelas, tidak ada data tersimpan", async ({ page }) => {
    const run = readRun();
    await page.goto(`/dashboard/report/${PROGRAM_SLUG}`);
    await page.locator("label", { hasText: "Sendiri" }).click();
    await page.route("**/api/activities", (route) => route.abort("internetdisconnected"));
    await page.getByRole("button", { name: "Kirim Laporan" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: "Tidak dapat terhubung ke server" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Kirim Laporan" })).toBeEnabled();
    await page.unroute("**/api/activities");
    expect(await activitiesOn(run.member.id, todayKey())).toHaveLength(0);
  });

  test("submit BERJAMAAH tersimpan pada tanggal hari ini (WIB)", async ({ page }) => {
    const run = readRun();
    await page.goto(`/dashboard/report/${PROGRAM_SLUG}`);
    await page.locator("label", { hasText: "Berjamaah" }).click();
    await page.getByRole("button", { name: "+ Tambah catatan (opsional)" }).click();
    await page.getByLabel(/Catatan/).fill("E2E: berjamaah di masjid asrama");
    await page.getByRole("button", { name: "Kirim Laporan" }).click();

    await expect(page.getByRole("status").filter({ hasText: "Laporan tersimpan" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Anda sudah mengisi laporan hari ini" }),
    ).toBeVisible();

    const rows = await activitiesOn(run.member.id, todayKey());
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(todayKey());
    expect(rows[0].status).toBe("JAMAAH");
    expect(rows[0].notes).toBe("E2E: berjamaah di masjid asrama");
    expect(await logCount(run.member.id, "SUBMIT_ACTIVITY")).toBe(1);
  });

  test("laporan kedua di hari yang sama ditolak (ALREADY_SUBMITTED)", async ({ page }) => {
    const run = readRun();
    const program = (await page.request.get(`/api/report/${PROGRAM_SLUG}`).then((r) => r.json()))
      .program;
    const res = await page.request.post("/api/activities", {
      headers: { "X-Requested-With": "fetch" },
      data: { programId: program.id, status: "SENDIRI" },
    });
    expect(res.status()).toBe(409);
    expect((await res.json()).code).toBe("ALREADY_SUBMITTED");
    expect(await activitiesOn(run.member.id, todayKey())).toHaveLength(1);
  });

  test("sudah mengisi: form tidak tampil lagi, beranda menampilkan status", async ({ page }) => {
    await page.goto(`/dashboard/report/${PROGRAM_SLUG}`);
    await expect(
      page.getByRole("heading", { name: "Anda sudah mengisi laporan hari ini" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Kirim Laporan" })).toHaveCount(0);

    await page.goto("/dashboard");
    await expect(page.getByText(/^Sudah lapor pukul \d{2}\.\d{2} WIB$/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Isi Laporan Subuh Hari Ini" })).toHaveCount(0);
  });
});

test.describe("Anggota — statistik & riwayat", () => {
  test("angka statistik sama dengan API dan database", async ({ page }) => {
    const run = readRun();
    const { stats, view } = await overview(page.request);

    // The API's counts match what is stored for this month.
    const stored = await count(
      `SELECT count(*) AS n FROM activities a JOIN programs p ON p.id = a.program_id
        WHERE a.user_id = $1 AND p.slug = $2 AND to_char(a.date, 'YYYY-MM') = $3`,
      [run.member.id, PROGRAM_SLUG, view.month],
    );
    expect(stats.jamaah + stats.sendiri).toBe(stored);

    await page.goto(`/dashboard/stats?program=${PROGRAM_SLUG}`);
    await expect(
      page.getByRole("img", { name: `Persentase berjamaah: ${stats.percentage}%` }),
    ).toBeVisible();
    expect(await tileValue(page, "Total hari")).toBe(String(stats.daysInMonth));
    expect(await tileValue(page, "Berjamaah")).toBe(String(stats.jamaah));
    expect(await tileValue(page, "Sendiri")).toBe(String(stats.sendiri));
    expect(await tileValue(page, "Belum isi")).toBe(String(stats.missed));
    await expect(
      page.getByText(`${stats.jamaah} dari ${stats.effectiveDays} hari terhitung`),
    ).toBeVisible();

    // Calendar: one labelled cell per day of the month.
    await expect(page.locator('ol[aria-label^="Kalender"] > li[aria-label]')).toHaveCount(
      stats.daysInMonth,
    );
  });

  test("grafik per pekan punya label aksesibel dan tooltip", async ({ page }) => {
    const { stats } = await overview(page.request);
    test.skip(stats.effectiveDays === 0, "bulan ini belum punya hari terhitung");
    await page.goto(`/dashboard/stats?program=${PROGRAM_SLUG}`);
    const chart = page.getByRole("img", {
      name: "Jumlah hari berjamaah, sendiri, dan belum isi per pekan",
    });
    await expect(chart).toBeVisible();
    await expect(chart.locator("[title]").first()).toHaveAttribute("title", /Berjamaah \d+/);
  });

  test("riwayat: satu baris per hari terhitung", async ({ page }) => {
    const { stats } = await overview(page.request);
    const listed = stats.days.filter((d) => LISTED.has(d.state)).length;
    await page.goto(`/dashboard/history?program=${PROGRAM_SLUG}`);
    await expect(page.getByRole("heading", { name: "Riwayat", level: 1 })).toBeVisible();
    await expect(page.getByText(`${stats.jamaah} berjamaah`)).toBeVisible();
    await expect(page.getByRole("main").locator("ul.card > li")).toHaveCount(listed);
  });

  test("bulan tidak bisa melewati bulan berjalan", async ({ page }) => {
    const { view } = await overview(page.request);
    await page.goto(`/dashboard/stats?program=${PROGRAM_SLUG}&month=2999-01`);
    await expect(page.getByRole("button", { name: /^Periode:/ })).toContainText(
      shortMonthLabel(view.month),
    );
    await page.getByRole("button", { name: /^Periode:/ }).click();
    await expect(
      page
        .getByRole("dialog", { name: "Pilih periode" })
        .getByRole("button", { name: "Tahun berikutnya" }),
    ).toBeDisabled();
  });

  test("statistik: beberapa bulan dijumlahkan, grafik per bulan, lalu kembali satu bulan", async ({
    page,
  }) => {
    await page.goto(`/dashboard/stats?program=${PROGRAM_SLUG}`);
    await expect(page.getByRole("heading", { name: "Kalender" })).toBeVisible();
    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "3 bulan" })
      .click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}/);
    const url = new URL(page.url());
    const from = url.searchParams.get("from")!;
    const to = url.searchParams.get("to")!;

    const res = await page.request.get(
      `/api/me/overview?program=${PROGRAM_SLUG}&from=${from}&to=${to}`,
    );
    expect(res.ok()).toBe(true);
    const api = (await res.json()) as Overview & {
      period: { months: number; perMonth: Array<{ stats: Overview["stats"] }> };
    };
    const months = monthsBetween(from, to);
    expect(api.period.months).toBe(months.length);
    expect(months.length).toBeGreaterThan(1);
    const sum = (key: "jamaah" | "effectiveDays") =>
      api.period.perMonth.reduce((n, m) => n + m.stats[key], 0);
    expect(api.stats.jamaah).toBe(sum("jamaah"));
    expect(api.stats.effectiveDays).toBe(sum("effectiveDays"));

    const summary = page.getByRole("region", { name: "Ringkasan periode" });
    await expect(
      summary.getByRole("img", { name: `Persentase berjamaah: ${api.stats.percentage}%` }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Per bulan" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Kalender" })).toHaveCount(0);

    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "Bulan ini" })
      .click();
    await expect(page).not.toHaveURL(/from=/);
    await expect(page.getByRole("heading", { name: "Kalender" })).toBeVisible();
  });

  // Same-route query navigations (period switch) must update the page without a full reload.
  test("riwayat: beberapa bulan dikelompokkan per bulan, lalu kembali satu bulan", async ({
    page,
  }) => {
    await page.goto(`/dashboard/history?program=${PROGRAM_SLUG}`);
    const description = page.getByRole("button", { name: /^Periode:/ });
    await expect(description).toBeVisible();
    const current = await description.innerText();

    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "3 bulan" })
      .click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}/);
    await expect(description).not.toHaveText(current);
    const url = new URL(page.url());
    const res = await page.request.get(
      `/api/me/overview?program=${PROGRAM_SLUG}&from=${url.searchParams.get("from")}&to=${url.searchParams.get("to")}`,
    );
    expect(res.ok()).toBe(true);
    const { stats } = (await res.json()) as Overview;
    const listed = stats.days.filter((d) => LISTED.has(d.state));
    await expect(page.getByRole("main").locator("ul.card > li")).toHaveCount(listed.length);
    const months = new Set(listed.map((d) => d.date.slice(0, 7)));
    for (const month of months) {
      await expect(page.getByRole("region", { name: formatMonth(month) })).toBeVisible();
    }
    expect(months.size).toBeGreaterThan(1);

    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "Bulan ini" })
      .click();
    await expect(page).not.toHaveURL(/from=/);
    await expect(description).toHaveText(current);
  });
});

test.describe("Anggota — saling mengingatkan", () => {
  test("daftar belum lapor hari ini sesuai API dan anggota grup", async ({ page }) => {
    const run = readRun();
    const res = await page.request.get("/api/home");
    expect(res.ok()).toBe(true);
    const home = (await res.json()) as {
      group: { id: string };
      reminders: Array<{
        program: { slug: string };
        total: number;
        reported: number;
        pending: Array<{ member: { id: string; name: string }; isSelf: boolean }>;
      }>;
    };
    expect(home.group.id).toBe(run.group.id);
    const subuh = home.reminders.find((r) => r.program.slug === PROGRAM_SLUG)!;
    expect(subuh).toBeDefined();
    // Active members (role USER) of the run's group; the loner may have just joined in groups.spec.
    const members = await count(
      `SELECT count(*) AS n FROM users WHERE group_id = $1 AND is_active AND role = 'USER'`,
      [run.group.id],
    );
    expect(subuh.total).toBe(members);
    expect(subuh.reported + subuh.pending.length).toBe(subuh.total);
    const reportedToday = await count(
      `SELECT count(*) AS n FROM activities a JOIN users u ON u.id = a.user_id
        WHERE a.program_id = (SELECT id FROM programs WHERE slug = $1 AND group_id = $2)
          AND a.date = $3::date AND u.is_active AND u.role = 'USER'`,
      [PROGRAM_SLUG, run.group.id, todayKey()],
    );
    expect(subuh.reported).toBe(reportedToday);
    // Nobody outside the group shows up.
    const ids = subuh.pending.map((p) => p.member.id);
    const outside = await count(
      `SELECT count(*) AS n FROM users WHERE id = ANY($1::uuid[]) AND group_id IS DISTINCT FROM $2`,
      [ids, run.group.id],
    );
    expect(outside).toBe(0);

    await page.goto("/dashboard");
    const card = page.getByTestId(`reminder-${PROGRAM_SLUG}`);
    await expect(card).toContainText(`${subuh.reported}/${subuh.total}`);
    // Collapsed to a summary line; the full list opens on demand.
    await expect(card.getByRole("listitem")).toHaveCount(0);
    await card.locator("summary").click();
    await expect(card.getByRole("listitem")).toHaveCount(subuh.pending.length);
    await expect(card).toContainText(`Pengisi ${run.tag} 00`);
    // Admins and super users are not on the list.
    await expect(card).not.toContainText(`Pengurus ${run.tag}`);
    await expect(card).not.toContainText(`Super ${run.tag}`);
  });
});

test.describe("Anggota — otorisasi", () => {
  test("USER tidak bisa membuka halaman admin", async ({ page }) => {
    for (const path of ["/admin/dashboard", "/admin/members", "/admin/programs", "/admin/groups"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dashboard$/);
    }
  });

  test("API admin menolak USER (403)", async ({ page }) => {
    for (const path of ["/api/admin/export", "/api/admin/members", "/api/admin/programs"]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(403);
      expect((await res.json()).code, path).toBe("FORBIDDEN");
    }
  });

  test("menu Admin tidak tampil untuk USER", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const name of ["Admin", "Anggota", "Program", "Grup"]) {
      await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
    }
  });
});
