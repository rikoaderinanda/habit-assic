import { expect, test, type APIRequestContext } from "@playwright/test";

import { formatMonth, monthsBetween, shortMonthLabel } from "./support/dates";
import { count, logCount, programActive, userRow } from "./support/db";
import { PROGRAM_SLUG, readRun, STATE } from "./support/fixtures";

test.use({ storageState: STATE.admin });

const LISTED = new Set(["JAMAAH", "SENDIRI", "HADIR", "MISSED", "PENDING"]);
const num = (text: string) => Number.parseInt(text.replace(/[^\d-]/g, ""), 10);

type Stats = {
  daysInMonth: number;
  effectiveDays: number;
  jamaah: number;
  sendiri: number;
  missed: number;
  percentage: number;
  days: Array<{ date: string; state: string }>;
};

async function getJson<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(path);
  expect(res.ok(), path).toBe(true);
  return res.json() as Promise<T>;
}

test.describe("Admin — dashboard", () => {
  test("statistik hari ini konsisten dengan API dan database", async ({ page }) => {
    const api = await getJson<{
      today: {
        totalMembers: number;
        reported: number;
        notReported: number;
        jamaah: number;
        sendiri: number;
      };
    }>(page.request, `/api/admin/dashboard?program=${PROGRAM_SLUG}`);
    expect(api.today.totalMembers).toBe(
      // Members (role USER) of the admin's own group only: admins and super users are not monitored.
      await count(
        `SELECT count(*) AS n FROM users WHERE is_active AND role = 'USER' AND group_id = $1`,
        [readRun().group.id],
      ),
    );

    await page.goto(`/admin/dashboard?program=${PROGRAM_SLUG}`);
    const region = page.getByRole("region", { name: "Statistik hari ini" });
    const metric = async (label: string) =>
      num(
        await region
          .locator("dl > div", { has: page.getByText(label, { exact: true }) })
          .locator("dd")
          .innerText(),
      );
    const jamaah = await metric("Berjamaah");
    const sendiri = await metric("Sendiri");
    const pending = await metric("Belum lapor");

    await expect(region.getByRole("img", { name: /^Sudah lapor hari ini: \d+%$/ })).toContainText(
      `${api.today.reported}/${api.today.totalMembers}`,
    );
    expect(jamaah + sendiri).toBe(api.today.reported);
    expect(api.today.reported + pending).toBe(api.today.totalMembers);
    expect(pending).toBe(api.today.notReported);

    // Who has not reported: collapsed to one line, opens into the full list.
    const strip = region.getByTestId("pending-members");
    await expect(strip).toContainText("Belum lapor:");
    await strip.locator("summary").click();
    await expect(strip.getByRole("link")).toHaveCount(api.today.notReported);
    await expect(page.getByRole("heading", { name: "Partisipasi harian" })).toBeVisible();
  });

  test("filter periode: satu bulan lalu tanpa bagian hari ini", async ({ page }) => {
    await page.goto(`/admin/dashboard?program=${PROGRAM_SLUG}`);
    const current = await getJson<{ view: { month: string } }>(
      page.request,
      `/api/admin/dashboard?program=${PROGRAM_SLUG}`,
    );
    const [y, m] = current.view.month.split("-").map(Number);
    const month = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;

    await page.getByRole("button", { name: /^Periode:/ }).click();
    const picker = page.getByRole("dialog", { name: "Pilih periode" });
    if (m === 1) await picker.getByRole("button", { name: "Tahun sebelumnya" }).click();
    await picker.getByRole("button", { name: formatMonth(month), exact: true }).click();
    await picker.getByRole("button", { name: "Terapkan" }).click();
    await expect(page).toHaveURL(new RegExp(`month=${month}`));

    const api = await getJson<{ average: number; today: unknown; summary: { members: number } }>(
      page.request,
      `/api/admin/dashboard?program=${PROGRAM_SLUG}&month=${month}`,
    );
    expect(api.today).toBeNull();
    await expect(
      page.getByRole("heading", { name: `Ringkasan ${formatMonth(month)}` }),
    ).toBeVisible();
    await expect(page.getByRole("region", { name: "Statistik hari ini" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Partisipasi harian" })).toBeVisible();
    const summary = page.getByRole("region", { name: `Ringkasan ${formatMonth(month)}` });
    await expect(summary.getByTestId("summary-average").locator("p").first()).toHaveText(
      `${api.average}%`,
    );
    await expect(summary).toContainText(`${api.summary.members} anggota`);
  });

  test("filter periode: beberapa bulan sekaligus (3 bulan)", async ({ page }) => {
    await page.goto(`/admin/dashboard?program=${PROGRAM_SLUG}`);
    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "3 bulan" })
      .click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}&to=\d{4}-\d{2}|to=\d{4}-\d{2}.*from=/);
    const url = new URL(page.url());
    const from = url.searchParams.get("from")!;
    const to = url.searchParams.get("to")!;

    const api = await getJson<{
      average: number;
      period: { from: string; to: string; months: number };
      trendBy: string;
      monthTrend: unknown[];
      today: unknown;
    }>(page.request, `/api/admin/dashboard?program=${PROGRAM_SLUG}&from=${from}&to=${to}`);
    expect(api.period).toEqual({ from, to, months: api.monthTrend.length });
    expect(api.period.months).toBeGreaterThan(1);
    expect(api.trendBy).toBe("month");
    // The period ends in the current month: today's card stays.
    expect(api.today).not.toBeNull();
    await expect(page.getByRole("heading", { name: "Partisipasi per bulan" })).toBeVisible();
    await expect(page.getByTestId("summary-average").locator("p").first()).toHaveText(
      `${api.average}%`,
    );
  });

  test("tab program berpindah program (navigasi query)", async ({ page }) => {
    await page.goto(`/admin/dashboard?program=${PROGRAM_SLUG}`);
    const tabs = page.getByRole("navigation", { name: "Pilih program" });
    const current = tabs.locator('[aria-current="page"]');
    await expect(current).toHaveText("Subuh Berjamaah");
    await expect(page.getByRole("region", { name: "Statistik hari ini" })).toBeVisible();
    await tabs.getByRole("link", { name: /Tadarus/ }).click();
    await expect(page).toHaveURL(/program=tadarus-quran/);
    await expect(current).toHaveText("Tadarus Qur'an");
    await expect(page.getByRole("region", { name: "Sesi tadarus" })).toBeVisible();
  });
});

test.describe("Admin — monitoring anggota", () => {
  test("search, pagination dan nilai baris sesuai API anggota", async ({ page, playwright }) => {
    const run = readRun();
    await page.goto(`/admin/members?program=${PROGRAM_SLUG}`);
    await page.getByLabel("Cari anggota").fill(run.tag);
    await expect(page).toHaveURL(new RegExp(`q=${run.tag}`));
    const pager = page.getByRole("navigation", { name: "Halaman" });
    await expect(pager).toContainText(`1–20 dari ${run.taggedMembers}`);

    await pager.getByRole("link", { name: "Halaman berikutnya" }).click();
    await expect(pager).toContainText(`21–${run.taggedMembers} dari ${run.taggedMembers}`);

    // Same numbers for the member (own statistics) and for the admin (monitoring row).
    const memberApi = await playwright.request.newContext({
      baseURL: test.info().project.use.baseURL,
      storageState: STATE.member,
    });
    const { stats } = await getJson<{ stats: Stats }>(
      memberApi,
      `/api/me/overview?program=${PROGRAM_SLUG}`,
    );
    await memberApi.dispose();

    await page.getByLabel("Cari anggota").fill(`${run.tag}-member`);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    const row = page.locator("tbody tr").first();
    await expect(row).toContainText(run.member.name);
    await expect(row).toContainText(`${stats.jamaah + stats.sendiri}/${stats.effectiveDays}`);
    await expect(row).toContainText(`${stats.percentage}%`);
  });

  test("sorting persentase turun/naik", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "kolom lengkap hanya di desktop");
    const run = readRun();
    const percentages = async () =>
      (await page.locator("tbody tr td:last-child").allInnerTexts()).map(num);

    await page.goto(`/admin/members?program=${PROGRAM_SLUG}&q=${run.tag}&sort=percentage&dir=desc`);
    await expect(page.locator("tbody tr")).toHaveCount(20);
    const desc = await percentages();
    expect(desc).toEqual([...desc].sort((a, b) => b - a));

    await page.getByRole("columnheader", { name: "%" }).getByRole("link").click();
    await expect(page).toHaveURL(/dir=asc/);
    await expect(page.getByRole("columnheader", { name: "%" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    const asc = await percentages();
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
  });

  test("filter bulan: nilai tidak valid kembali ke bulan berjalan", async ({ page }) => {
    const { view } = await getJson<{ view: { month: string } }>(
      page.request,
      `/api/admin/members?program=${PROGRAM_SLUG}`,
    );
    for (const month of ["abc", "2999-01", "2026-13"]) {
      await page.goto(`/admin/members?program=${PROGRAM_SLUG}&month=${month}`);
      await expect(page.getByRole("button", { name: /^Periode:/ })).toContainText(
        shortMonthLabel(view.month),
      );
    }
    await expect(page.getByRole("button", { name: /^Periode:/ })).toBeVisible();
  });

  test("filter periode: beberapa bulan dijumlahkan per anggota, export ikut periode", async ({
    page,
  }) => {
    const run = readRun();
    await page.goto(`/admin/members?program=${PROGRAM_SLUG}&q=${run.tag}`);
    await page.getByRole("button", { name: /^Periode:/ }).click();
    await page
      .getByRole("dialog", { name: "Pilih periode" })
      .getByRole("button", { name: "3 bulan" })
      .click();
    await expect(page).toHaveURL(/from=\d{4}-\d{2}/);
    const url = new URL(page.url());
    const from = url.searchParams.get("from")!;
    const to = url.searchParams.get("to")!;
    expect(url.searchParams.get("q")).toBe(run.tag);

    type Members = {
      period: { from: string; to: string; months: number };
      rows: Array<{ member: { id: string }; jamaah: number; effectiveDays: number }>;
    };
    const base = `/api/admin/members?program=${PROGRAM_SLUG}&q=${run.tag}&sort=name&dir=asc`;
    const range = await getJson<Members>(page.request, `${base}&from=${from}&to=${to}`);
    const months = monthsBetween(from, to);
    expect(range.period).toEqual({ from, to, months: months.length });
    expect(months.length).toBeGreaterThan(1);
    // Each member's numbers are the sum of the months in the period.
    const single = await Promise.all(
      months.map((m) => getJson<Members>(page.request, `${base}&month=${m}`)),
    );
    for (const row of range.rows) {
      const per = single.map((s) => s.rows.find((r) => r.member.id === row.member.id));
      expect(row.jamaah).toBe(per.reduce((n, r) => n + (r?.jamaah ?? 0), 0));
      expect(row.effectiveDays).toBe(per.reduce((n, r) => n + (r?.effectiveDays ?? 0), 0));
    }

    const href = await page.getByRole("link", { name: /CSV/ }).getAttribute("href");
    expect(href).toContain(`from=${from}`);
    expect(href).toContain(`to=${to}`);
  });

  test("detail anggota: ringkasan dan riwayat sesuai API", async ({ page }) => {
    const run = readRun();
    const { stats } = await getJson<{ stats: Stats }>(
      page.request,
      `/api/admin/members/${run.target.id}?program=${PROGRAM_SLUG}`,
    );
    await page.goto(`/admin/members/${run.target.id}?program=${PROGRAM_SLUG}`);
    await expect(page.getByRole("heading", { name: run.target.name, level: 1 })).toBeVisible();
    await expect(
      page.getByRole("img", { name: `Persentase berjamaah: ${stats.percentage}%` }),
    ).toBeVisible();
    const listed = stats.days.filter((d) => LISTED.has(d.state)).length;
    await expect(page.getByRole("region", { name: "Riwayat" }).locator("li")).toHaveCount(listed);
  });

  test("detail anggota: klik bulan sebelumnya (navigasi query)", async ({ page }) => {
    const run = readRun();
    await page.goto(`/admin/members/${run.target.id}`);
    await expect(page.getByRole("heading", { name: run.target.name, level: 1 })).toBeVisible();
    await page.getByRole("link", { name: /Bulan sebelumnya/ }).click();
    await expect(page).toHaveURL(/month=\d{4}-\d{2}/);
    await expect(page.getByRole("heading", { name: run.target.name, level: 1 })).toBeVisible();
  });
});

test.describe.serial("Admin — aksi yang mengubah data", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "mengubah data: dijalankan sekali");
  });

  test("export CSV mengikuti filter", async ({ page }) => {
    const run = readRun();
    await page.goto(`/admin/members?program=${PROGRAM_SLUG}&q=${run.tag}`);
    const link = page.getByRole("link", { name: /CSV/ });
    await expect(link).toHaveAttribute("href", new RegExp(`/api/admin/export\\?.*q=${run.tag}`));

    const res = await page.request.get((await link.getAttribute("href"))!);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect(res.headers()["content-disposition"]).toMatch(/subuh-berjamaah-\d{4}-\d{2}\.csv/);
    const body = await res.body();
    // UTF-8 BOM so Excel opens Indonesian names correctly.
    expect([...body.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = body.subarray(3).toString("utf8").trim().split("\r\n");
    expect(lines[0]).toBe(
      "Nama,Email,Jumlah Jamaah,Jumlah Sendiri,Belum Isi,Total Input,Hari Terhitung,Persentase (%)",
    );
    expect(lines).toHaveLength(run.taggedMembers + 1);
    expect(await logCount(run.admin.id, "EXPORT_CSV")).toBe(1);
  });

  test("jadikan admin lalu cabut kembali", async ({ page }) => {
    const run = readRun();
    await page.goto(`/admin/members/${run.target.id}`);
    // A group admin cannot hand out super user rights.
    await expect(page.getByRole("button", { name: "Jadikan super user" })).toHaveCount(0);

    await page.getByRole("button", { name: "Jadikan admin" }).click();
    const dialog = page.getByRole("dialog", { name: "Jadikan admin?" });
    await dialog.getByRole("button", { name: "Jadikan admin" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Anggota dijadikan admin grup." }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Jadikan anggota" })).toBeVisible();
    expect((await userRow(run.target.id)).role).toBe("ADMIN");

    await page.getByRole("button", { name: "Jadikan anggota" }).click();
    await page
      .getByRole("dialog", { name: "Jadikan anggota?" })
      .getByRole("button", { name: "Jadikan anggota" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Akses admin dicabut." }),
    ).toBeVisible();
    expect((await userRow(run.target.id)).role).toBe("USER");
  });

  test("nonaktifkan anggota memutus sesinya, aktifkan kembali memulihkan", async ({
    page,
    browser,
  }) => {
    const run = readRun();
    await page.goto(`/admin/members/${run.target.id}`);
    await page.getByRole("button", { name: "Nonaktifkan" }).click();
    await page
      .getByRole("dialog", { name: "Nonaktifkan anggota?" })
      .getByRole("button", { name: "Nonaktifkan" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Anggota dinonaktifkan." }),
    ).toBeVisible();
    expect((await userRow(run.target.id)).is_active).toBe(false);

    const targetContext = await browser.newContext({ storageState: STATE.target });
    const targetPage = await targetContext.newPage();
    await targetPage.goto("/dashboard");
    await expect(targetPage).toHaveURL(/\/login\?/);
    await expect(targetPage.getByRole("alert")).toContainText("Sesi tidak berlaku");

    await page.getByRole("button", { name: "Aktifkan" }).click();
    await page
      .getByRole("dialog", { name: "Aktifkan kembali?" })
      .getByRole("button", { name: "Aktifkan" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Anggota diaktifkan kembali." }),
    ).toBeVisible();

    await targetPage.goto("/dashboard");
    await expect(targetPage).toHaveURL(/\/dashboard$/);
    await expect(targetPage.getByRole("heading", { level: 1 })).toContainText("Target");
    await targetContext.close();
  });

  test("admin tidak bisa mengubah akunnya sendiri", async ({ page }) => {
    const run = readRun();
    await page.goto(`/admin/members/${run.admin.id}`);
    await expect(page.getByText("Ini akun Anda")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nonaktifkan" })).toHaveCount(0);

    const res = await page.request.patch(`/api/admin/members/${run.admin.id}/active`, {
      headers: { "X-Requested-With": "fetch" },
      data: { isActive: false },
    });
    expect(res.status()).toBe(409);
    expect((await res.json()).code).toBe("SELF_CHANGE");
  });

  test("buat program baru (dengan validasi) lalu nonaktifkan", async ({ page }) => {
    const run = readRun();
    const name = `${run.tag} Tahajud`;
    const slug = `${run.tag}-tahajud`;
    await page.goto("/admin/programs");
    await page.getByRole("button", { name: "Program baru" }).click();
    const dialog = page.getByRole("dialog", { name: "Program baru" });
    await dialog.getByLabel("Nama program").fill(name);
    await expect(dialog.getByLabel("Slug (alamat URL)")).toHaveValue(slug);
    await dialog.getByLabel("Tanggal mulai").fill("2030-01-10");
    await dialog.getByLabel("Tanggal selesai").fill("2030-01-01");
    await dialog.getByRole("button", { name: "Buat program" }).click();
    await expect(
      dialog.getByText("Tanggal selesai tidak boleh sebelum tanggal mulai"),
    ).toBeVisible();

    await dialog.getByLabel("Tanggal selesai").fill("");
    await dialog.getByRole("button", { name: "Buat program" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Program berhasil dibuat." }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
    expect(await programActive(slug)).toBe(true);

    await page.getByRole("switch", { name: `${name} aktif` }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Program dinonaktifkan." }),
    ).toBeVisible();
    await expect(page.getByRole("switch", { name: `${name} aktif` })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(await programActive(slug)).toBe(false);
  });
});
