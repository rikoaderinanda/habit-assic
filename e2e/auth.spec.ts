import { expect, test } from "@playwright/test";

import { readRun, STATE } from "./support/fixtures";

test.describe("Autentikasi — tanpa login", () => {
  for (const path of [
    "/",
    "/dashboard",
    "/dashboard/stats",
    "/admin/dashboard",
    "/admin/members",
  ]) {
    test(`${path} diarahkan ke /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login\?returnUrl=/);
      await expect(page.getByRole("link", { name: "Lanjutkan dengan Google" })).toBeVisible();
    });
  }

  test("API menolak tanpa sesi (401 JSON)", async ({ request }) => {
    for (const path of ["/api/me", "/api/home", "/api/admin/export"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(401);
      expect((await res.json()).code, path).toBe("UNAUTHENTICATED");
    }
  });

  test("permintaan yang mengubah data tanpa header CSRF ditolak (403)", async ({ request }) => {
    const res = await request.post("/api/activities", { data: {} });
    expect(res.status()).toBe(403);
    expect((await res.json()).code).toBe("CSRF");
  });

  test("halaman login: judul, noindex, pesan error ramah", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Jaga Subuh, jaga istiqamah." })).toBeVisible();
    await expect(page).toHaveTitle("Login · Habit Assic");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

    for (const [code, title] of [
      ["AccountDisabled", "Akun dinonaktifkan"],
      ["SessionInvalid", "Sesi tidak berlaku"],
      ["AccessDenied", "Akses ditolak"],
      ["EmailNotVerified", "Email belum terverifikasi"],
      ["KodeTidakDikenal", "Login sedang bermasalah"],
    ]) {
      await page.goto(`/login?error=${code}`);
      await expect(page.getByRole("alert")).toContainText(title);
    }
  });

  test("tombol Google memulai OAuth dengan redirect_uri, scope dan PKCE yang benar", async ({
    page,
    request,
    baseURL,
  }) => {
    await page.goto("/login?returnUrl=%2Fdashboard%2Fstats");
    const href = "/api/auth/login?returnUrl=%2Fdashboard%2Fstats";
    await expect(page.getByRole("link", { name: "Lanjutkan dengan Google" })).toHaveAttribute(
      "href",
      href,
    );

    // Follow the API's redirect without leaving for Google.
    const res = await request.get(href, { maxRedirects: 0 });
    expect(res.status()).toBe(302);
    const url = new URL(res.headers()["location"]);
    expect(`${url.origin}${url.pathname}`).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("redirect_uri")).toBe(`${baseURL}/api/auth/callback/google`);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid profile email");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });
});

test.describe("Autentikasi — dengan sesi", () => {
  test.use({ storageState: STATE.member });

  test("sesi valid membuka beranda dan /login kembali ke aplikasi", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Assalamu'alaikum, Anggota",
    );
    await page.goto("/login");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("returnUrl ke situs lain tidak dipakai (open redirect)", async ({ page }) => {
    for (const target of ["https://evil.example/phish", "//evil.example/phish"]) {
      await page.goto(`/login?returnUrl=${encodeURIComponent(target)}`);
      await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/dashboard$/);
    }
  });

  test("keluar menghapus sesi", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "sekali saja");
    const run = readRun();
    await page.goto("/dashboard");
    await page
      .getByRole("button", { name: `Menu akun ${run.member.name}` })
      .filter({ visible: true })
      .click();
    await page.getByRole("menuitem", { name: "Keluar" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?returnUrl=/);
  });
});
