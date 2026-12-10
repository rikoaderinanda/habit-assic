/**
 * Cross-cutting UI quality gates: WCAG 2.1 AA (axe), no horizontal scrolling, no runtime errors,
 * public PWA assets and security headers.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { readRun, STATE } from "./support/fixtures";

const MEMBER_PAGES = [
  "/dashboard",
  "/dashboard/report/subuh-berjamaah",
  "/dashboard/stats",
  "/dashboard/history",
  "/dashboard/habits",
];
const ADMIN_PAGES = ["/admin/dashboard", "/admin/members", "/admin/programs", "/admin/groups"];

/** Waits until the page shows content (no loading skeleton) and no request is in flight. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
}

async function audit(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(path);
  await settle(page);

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const violations = axe.violations.map(
    (v) =>
      `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} (${n.any[0]?.message ?? v.help})`).join(", ")}`,
  );
  expect(violations, `axe violations on ${path}`).toEqual([]);

  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `horizontal overflow on ${path}`).toBeLessThanOrEqual(innerWidth);
  expect(errors, `runtime errors on ${path}`).toEqual([]);
}

test.describe("Kualitas — halaman publik", () => {
  test("login lolos audit", async ({ page }) => {
    await audit(page, "/login");
  });

  test("URL tak dikenal tanpa login diarahkan ke /login", async ({ page }) => {
    await page.goto("/tidak-ada-halaman-ini");
    await expect(page).toHaveURL(/\/login\?returnUrl=/);
  });

  test("endpoint API tak dikenal menjawab 404 JSON, bukan halaman SPA", async ({ request }) => {
    const res = await request.get("/api/tidak-ada");
    expect(res.status()).toBe(404);
    expect((await res.json()).code).toBe("NOT_FOUND");
  });

  test("ikon, manifest dan robots dapat diakses tanpa login", async ({ request }) => {
    for (const [path, type] of [
      ["/icon.svg", "image/svg+xml"],
      ["/icon-maskable.svg", "image/svg+xml"],
      ["/manifest.webmanifest", "application/manifest+json"],
      ["/robots.txt", "text/plain"],
    ] as const) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(200);
      expect(res.headers()["content-type"], path).toContain(type);
    }
    expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \//);
  });

  test("security headers terpasang, respons API tidak di-cache", async ({ request }) => {
    const h = (await request.get("/login")).headers();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-robots-tag"]).toContain("noindex");
    expect(h["x-powered-by"]).toBeUndefined();

    const api = (await request.get("/api/health")).headers();
    expect(api["cache-control"]).toBe("no-store");
  });
});

test.describe("Kualitas — halaman anggota", () => {
  test.use({ storageState: STATE.member });

  for (const path of MEMBER_PAGES) {
    test(`${path} lolos audit`, async ({ page }) => {
      await audit(page, path);
    });
  }

  test("404 bermerek untuk pengguna yang login", async ({ page }) => {
    await page.goto("/tidak-ada-halaman-ini");
    await expect(page.getByRole("heading", { name: "Halaman tidak ditemukan" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Kembali ke Beranda" })).toBeVisible();
  });

  test("link 'Lewati ke konten' adalah fokus pertama", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "keyboard");
    await page.goto("/dashboard");
    await settle(page);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Lewati ke konten" })).toBeFocused();
  });

  test("tema gelap lolos audit kontras", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "sekali saja");
    await page.emulateMedia({ colorScheme: "dark" });
    for (const path of MEMBER_PAGES) await audit(page, path);
  });
});

test.describe("Kualitas — halaman admin", () => {
  test.use({ storageState: STATE.admin });

  for (const path of [...ADMIN_PAGES, "detail"]) {
    test(`${path === "detail" ? "/admin/members/:id" : path} lolos audit`, async ({ page }) => {
      await audit(page, path === "detail" ? `/admin/members/${readRun().member.id}` : path);
    });
  }

  test("tablet 768px tanpa scroll horizontal", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "sekali saja");
    await page.setViewportSize({ width: 768, height: 1000 });
    for (const path of [...MEMBER_PAGES, ...ADMIN_PAGES]) {
      await page.goto(path);
      await settle(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("Kualitas — super user & anggota baru", () => {
  test.describe("super user", () => {
    test.use({ storageState: STATE.superUser });
    for (const path of ["/admin/groups", "/admin/members", `detail`]) {
      test(`${path === "detail" ? "/admin/members/:id" : path} (super user) lolos audit`, async ({
        page,
      }) => {
        await audit(page, path === "detail" ? `/admin/members/${readRun().target.id}` : path);
      });
    }
  });

  test.describe("tanpa grup", () => {
    test.use({ storageState: STATE.loner });
    test("halaman gabung grup lolos audit", async ({ page }) => {
      await audit(page, "/dashboard");
      await expect(page.getByRole("heading", { name: "Gabung ke grup" })).toBeVisible();
    });
  });
});
