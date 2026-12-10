# Habit Assic — Testing

> Stack React + ASP.NET Core .NET 10. Terakhir dijalankan: 10 Desember 2026.

## Ringkasan hasil

| Lapisan | Tools | Jumlah | Hasil |
|---|---|---|---|
| Unit backend (aturan bisnis + connection string + kode undangan) | xUnit | 72 test · 6 file | ✅ 72/72 |
| Pemetaan EF Core ↔ skema DB | xUnit, opt-in `HABIT_DB_TESTS=1` | 1 test | ✅ terhadap salinan data produksi yang sudah dimigrasi ke grup (Desember 2026, PostgreSQL 17 lokal) |
| Unit frontend | Vitest | 8 test · 1 file | ✅ 8/8 |
| Statis | TypeScript strict, Prettier, .NET `TreatWarningsAsErrors` | — | ✅ bersih |
| End-to-end | Playwright + axe-core, API .NET nyata (mode Production) + SPA build + PostgreSQL 17 lokal | 71 skenario × 2 viewport (desktop 1280 · mobile 390) | ✅ 126 lolos · 16 sengaja dilewati di mobile (Desember 2026, fitur grup) |

Test unit backend adalah port dari test unit stack lama: statistik bulanan (contoh brief 30 hari · 25/4/1 · **83%**),
anggota baru, periode program, streak, jadwal mingguan, mushaf/khatam, monitoring (search/sort/filter/halaman),
CSV aman, redirect aman, batas tanggal WIB.

## Cara menjalankan

```bash
npm run verify           # semua yang dijalankan pre-push hook: frontend typecheck + test + format, lalu dotnet test
npm run test:api         # dotnet test backend/HabitAssic.slnx
npm run test:web         # vitest frontend
npm run test:e2e         # Playwright (butuh E2E_DATABASE_URL, lihat di bawah)
```

Test pemetaan database (read-only, butuh `DATABASE_URL` di env atau `.env` root):

```bash
HABIT_DB_TESTS=1 dotnet test backend/HabitAssic.slnx
```

**Pre-push hook:** setiap `git push` menjalankan `npm run verify`; push dibatalkan kalau gagal. Hanya untuk darurat: `git push --no-verify`.

## End-to-end otomatis (Playwright)

Suite di [e2e/](../e2e/) menjalankan stack sungguhan: `playwright.config.ts` membangun SPA ke `wwwroot`, lalu menjalankan
API .NET (mode **Production**) di `http://localhost:5180` yang terhubung ke database di `E2E_DATABASE_URL`.
Tidak dijalankan pre-push hook karena butuh database.

Persiapan sekali:

```bash
docker run -d --name habit-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:55432:5432 postgres:17-alpine
export DATABASE_URL="postgresql://postgres:postgres@localhost:55432/postgres" DIRECT_URL="$DATABASE_URL"
npm run db:deploy && npm run db:seed
npm --prefix e2e install && npm --prefix e2e run install-browsers
```

Menjalankan:

```bash
export E2E_DATABASE_URL="postgresql://postgres:postgres@localhost:55432/postgres"
npm run test:e2e                         # semua (±3 menit); laporan HTML: npm --prefix e2e run report
npm --prefix e2e test -- member.spec.ts  # satu file; --project=desktop, -g "<judul>", --ui
```

Cara kerjanya:

- **Database:** hanya `E2E_DATABASE_URL` yang dipakai (bukan `DATABASE_URL` di `.env`), dan host selain localhost ditolak
  kecuali `E2E_ALLOW_REMOTE_DB=1`. `global-setup.ts` membuat grup uji `e2e<id> Grup Uji` (dengan program bawaannya sendiri),
  26 user uji (`e2e<id>-…@test.local`: anggota, admin grup, super user, target, 21 pengisi, dan 1 user tanpa grup) +
  riwayat 13 hari; `global-teardown.ts` menghapus semuanya (termasuk grup, log, dan program yang dibuat test). Data asli
  tidak disentuh.
- **Login tanpa Google:** [backend/tests/HabitAssic.TestSession](../backend/tests/HabitAssic.TestSession/Program.cs) menulis
  key ring Data Protection (`e2e/.keys`) sebelum API start, lalu membuat cookie `habit.session` yang sama persis dengan
  hasil login Google (claim user id saja). API tidak punya endpoint login khusus test. Redirect ke Google (redirect_uri,
  scope, PKCE) diuji tanpa benar-benar login; login Google sungguhan tetap checklist manual M1/M2.
- **Proyek:** `desktop` (1280px) dan `mobile` (Pixel 7, 390px). Test yang mengubah data hanya jalan di desktop, kecuali `groups.spec.ts` (nama grup per proyek, user tanpa grup dikembalikan setelah tiap test).

| File | Isi |
|---|---|
| `auth.spec.ts` | Redirect ke login, 401/403 JSON, CSRF, pesan error login, OAuth redirect + PKCE, open redirect, logout |
| `member.spec.ts` | Beranda, "Belum lapor hari ini" = API = DB (hanya anggota grup), lapor Subuh (validasi, server tak terjangkau, simpan + cek DB/audit, duplikat 409), statistik & riwayat = API = DB, navigasi bulan, otorisasi USER |
| `admin.spec.ts` | Dashboard = API = DB, monitoring (search, halaman, sort, bulan tidak valid), angka anggota = angka admin (M4), detail, export CSV (BOM, header, audit), role, nonaktif memutus sesi (M6), akun sendiri (SELF_CHANGE), buat/nonaktifkan program |
| `groups.spec.ts` | Gabung dengan kode undangan (kode salah, format longgar, 409 kedua kali), 403 `NO_GROUP`, admin hanya melihat grupnya (404 anggota grup lain, 403 SUPER_USER), super user membuat grup (program bawaan), memasukkan user tanpa grup, pemilih grup, menonaktifkan grup |
| `quality.spec.ts` | axe WCAG 2.1 AA semua halaman (termasuk tema gelap), tanpa scroll horizontal (390/768/1280), tanpa error runtime, aset PWA, security header, API 404 JSON |

## Uji manual lokal tanpa Supabase

1. Jalankan PostgreSQL lokal (sama dengan E2E di atas, port 55432).
2. Arahkan migrasi & backend ke DB itu (override `.env`):
   ```bash
   export DATABASE_URL="postgresql://postgres:postgres@localhost:55432/postgres"
   export DIRECT_URL="$DATABASE_URL"
   npm run db:deploy && npm run db:seed
   npm run dev:api   # terminal 1
   npm run dev:web   # terminal 2
   ```
3. Login Google sungguhan butuh `AUTH_GOOGLE_*` yang valid. Untuk uji tanpa Google, set `DATA_PROTECTION_KEYS_PATH` saat
   menjalankan API lalu buat cookie dengan `dotnet run --project backend/tests/HabitAssic.TestSession -- mint <folder-keys> <user-id>`
   (nilai cookie `habit.session`). Tidak ada login backdoor di kode production.

## Checklist manual (sebelum rilis)

| # | Langkah | Hasil yang diharapkan |
|---|---|---|
| M1 | Login dengan akun Google di `ADMIN_EMAILS` | Masuk ke `/dashboard`, badge Admin, menu admin tampil |
| M2 | Login dengan akun Google lain | Masuk sebagai anggota; `/admin/*` menampilkan akses ditolak / kembali ke beranda |
| M3 | **Lapor** → Berjamaah → Kirim, lalu kirim lagi | Sukses, lalu "Anda sudah mengisi laporan hari ini"; tanggal = hari ini (WIB) |
| M4 | **Statistik** / **Riwayat** → pindah bulan | Angka sama dengan detail anggota di halaman admin |
| M5 | Admin → Anggota → search, sort, filter, halaman → **Export CSV** | CSV terunduh, nama berhuruf khusus tampil benar di Excel/Sheets |
| M6 | Admin → nonaktifkan anggota uji | Sesi anggota itu langsung ditolak pada request berikutnya |
| M7 | Di HP: menu browser → "Add to Home Screen" | Ikon aplikasi, terbuka tanpa address bar |
| M8 | Restart container | Pengguna tetap login (key ring persisten) |

## Struktur

```text
backend/tests/HabitAssic.Tests/
├─ AttendanceStatsTests.cs   # tanggal WIB, statistik, streak, jadwal
├─ MonitoringTests.cs        # monitoring admin, CSV, redirect aman
├─ TadarusTests.cs           # mushaf, bacaan, progres khatam
└─ DbMappingTests.cs         # opt-in: model EF Core vs skema DB
backend/tests/HabitAssic.TestSession/ # alat E2E: key ring + cookie sesi uji (tidak ikut deploy)
frontend/src/lib/lib.test.ts # helper tanggal, label, mushaf (form), query string
e2e/                         # Playwright: *.spec.ts, global-setup/teardown, support/
```

## Batasan yang diketahui

- **Belum diuji terhadap Supabase dev & login Google sungguhan** (REFACTOR_PLAN D3b): project Supabase dev sedang tidak bisa diakses.
- E2E memakai cookie hasil minting, bukan login Google sungguhan; checklist M1/M2 tetap manual.
- Lapor **Tadarus** belum ada di E2E (jadwalnya mingguan, jadi hasil test akan bergantung hari); logikanya dicakup xUnit.
- "Super user aktif terakhir tidak bisa dicabut" (`LAST_SUPER_USER`) belum otomatis: butuh database tanpa super user lain.
