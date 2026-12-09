# Habit Assic — Testing

> Stack React + ASP.NET Core .NET 10. Terakhir dijalankan: 10 November 2026.

## Ringkasan hasil

| Lapisan | Tools | Jumlah | Hasil |
|---|---|---|---|
| Unit backend (aturan bisnis) | xUnit | 53 test · 4 file | ✅ 53/53 |
| Pemetaan EF Core ↔ skema DB | xUnit, opt-in `HABIT_DB_TESTS=1` | 1 test | ✅ terhadap skema hasil `db:deploy` (Oktober 2026, PostgreSQL 17 lokal) |
| Unit frontend | Vitest | 8 test · 1 file | ✅ 8/8 |
| Statis | TypeScript strict, Prettier, .NET `TreatWarningsAsErrors` | — | ✅ bersih |
| End-to-end | Manual + cookie sesi uji, 360–1280px, light & dark | semua halaman | ✅ (Oktober 2026, DB lokal) |

Test unit backend adalah port dari test unit stack lama: statistik bulanan (contoh brief 30 hari · 25/4/1 · **83%**),
anggota baru, periode program, streak, jadwal mingguan, mushaf/khatam, monitoring (search/sort/filter/halaman),
CSV aman, redirect aman, batas tanggal WIB.

## Cara menjalankan

```bash
npm run verify           # semua yang dijalankan pre-push hook: frontend typecheck + test + format, lalu dotnet test
npm run test:api         # dotnet test backend/HabitAssic.slnx
npm run test:web         # vitest frontend
```

Test pemetaan database (read-only, butuh `DATABASE_URL` di env atau `.env` root):

```bash
HABIT_DB_TESTS=1 dotnet test backend/HabitAssic.slnx
```

**Pre-push hook:** setiap `git push` menjalankan `npm run verify`; push dibatalkan kalau gagal. Hanya untuk darurat: `git push --no-verify`.

## Uji lokal end-to-end tanpa Supabase

1. Jalankan PostgreSQL lokal: `docker run -d --name habit-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17-alpine`
2. Arahkan migrasi & backend ke DB itu (override `.env`):
   ```bash
   export DATABASE_URL="postgresql://postgres:postgres@localhost:5432/postgres"
   export DIRECT_URL="$DATABASE_URL"
   npm run db:deploy && npm run db:seed
   npm run dev:api   # terminal 1
   npm run dev:web   # terminal 2
   ```
3. Login Google sungguhan butuh `AUTH_GOOGLE_*` yang valid. Untuk uji tanpa Google, buat cookie sesi uji dengan key ring
   DataProtection aplikasi (nama aplikasi `habit-assic`, folder `DATA_PROTECTION_KEYS_PATH`) berisi claim user id dari tabel `users`.
   Tidak ada login backdoor di kode production.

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
frontend/src/lib/lib.test.ts # helper tanggal, label, mushaf (form), query string
```

## Batasan yang diketahui

- **Belum diuji terhadap Supabase dev & login Google sungguhan** (REFACTOR_PLAN D3b): project Supabase dev sedang tidak bisa diakses.
- **E2E otomatis belum di-port** (REFACTOR_PLAN D7). Suite Playwright lama (Next.js) sudah dihapus bersama kode Next.js;
  ada di riwayat git (commit `59ef15c`, folder `tests/e2e`) sebagai acuan skenario.
- "Admin aktif terakhir tidak bisa dicabut" (`LAST_ADMIN`) diverifikasi manual, belum otomatis.
