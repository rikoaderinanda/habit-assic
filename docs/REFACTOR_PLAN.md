# Rencana Perombakan — React + .NET 10

> Branch: `refactor/react-dotnet` · Mulai: 15 Oktober 2026
> Tujuan: memisahkan aplikasi Next.js monolit menjadi **SPA React (Vite)** + **ASP.NET Core (.NET 10) Web API**,
> sekaligus merapikan UI/UX agar lebih ringan, bersih, dan modern. Aturan bisnis (BR-1 … BR-15 di
> [ARCHITECTURE.md](ARCHITECTURE.md)) **tidak berubah**, dan database PostgreSQL yang sama dipakai apa adanya
> (tanpa migrasi data).

## 1. Arsitektur target

```text
Browser ──▶ ASP.NET Core (.NET 10)  ─┬─ /api/*        Minimal API (JSON, cookie auth)
            Kestrel / container      ├─ /api/auth/*   Google OAuth (cookie, user id saja)
                                     └─ /*            file statis SPA React (wwwroot, fallback index.html)
                                           │
                                           ▼
                                     PostgreSQL (Supabase) — skema yang sama dengan Prisma
```

| Lapisan | Sebelum | Sesudah |
|---|---|---|
| UI | Next.js 15 RSC + Server Actions, shadcn/Radix, Recharts | React 19 + Vite, React Router, TanStack Query, Tailwind 4, komponen ringan sendiri, chart SVG/CSS |
| API | Server Actions + 1 Route Handler | ASP.NET Core Minimal API (`/api/...`) |
| Auth | Auth.js v5 (JWT cookie) | Cookie auth ASP.NET + Google OAuth (`/api/auth/callback/google`, redirect URI Google **tetap sama**) |
| Data | Prisma 6 | EF Core 10 + Npgsql, dipetakan ke tabel/enum yang sudah ada |
| Validasi | Zod | Validasi eksplisit di endpoint (pesan bahasa Indonesia sama) |
| Test | Vitest + Playwright | xUnit (aturan bisnis) + Vitest (helper frontend) + Playwright E2E (`e2e/`, stack nyata) |
| Deploy | Vercel | 1 container (Dockerfile multi-stage): API + SPA statis |

Keputusan penting:

- **Logika bisnis pindah ke backend.** Statistik bulanan, streak, jadwal program, progres khatam, monitoring
  dihitung di C# (`Domain/Rules`). Frontend hanya merender DTO, jadi angka admin & anggota tetap identik.
  Data statis mushaf juga disalin ke frontend hanya untuk form (daftar surah, hitung ayat secara langsung).
- **Satu origin.** SPA disajikan oleh backend → cookie `SameSite=Lax`, tanpa CORS. Saat dev, Vite mem-proxy `/api`.
- **CSRF:** semua request non-GET ke `/api` wajib membawa header `X-Requested-With: fetch` (tidak bisa dikirim
  lintas origin tanpa preflight) + cookie `SameSite=Lax`.
- **Role tidak disimpan di cookie** (sama seperti sebelumnya): setiap request membaca role & `isActive` dari DB.

## 2. Daftar task

Status: ✅ selesai · 🟡 sebagian · ⬜ belum

### Fase A — Fondasi
- ✅ A1. Dokumen rencana ini
- ✅ A2. Solusi .NET 10 (`backend/HabitAssic.slnx`): `HabitAssic.Api` + `HabitAssic.Tests`
- ✅ A3. Proyek Vite + React + TS + Tailwind 4 (`frontend/`)
- ✅ A4. Konfigurasi env (nama variabel sama, `.env` root dibaca saat Development), proxy dev, skrip root (`dev:web`, `dev:api`, `verify:web`, `verify:api`)

### Fase B — Backend
- ✅ B1. Entity + `AppDbContext` dipetakan ke skema existing (snake_case, enum PG, `int[]`, `jsonb`)
- ✅ B2. Port aturan bisnis: tanggal WIB, jendela & jadwal program, statistik bulanan, streak, data mushaf,
  progres tadarus, monitoring, CSV aman
- ✅ B3. Auth Google + cookie, bootstrap `ADMIN_EMAILS`, akun nonaktif, email belum terverifikasi, audit `LOGIN`
- ✅ B4. Endpoint anggota: `me`, beranda, lapor (shalat & tadarus), statistik/riwayat
- ✅ B5. Endpoint admin: dashboard, monitoring (search/sort/filter/page), detail anggota, role/status, program CRUD, export CSV
- ✅ B6. Audit log, header keamanan, penanganan error generik, proteksi CSRF
- ✅ B7. Unit test xUnit untuk aturan bisnis

### Fase C — Frontend + UI/UX baru
- ✅ C1. Design tokens baru (light + **dark mode**), tipografi, komponen dasar ringan
- ✅ C2. App shell: sidebar desktop, bottom nav mobile, menu pengguna, toast
- ✅ C3. Login
- ✅ C4. Beranda, Lapor (shalat & tadarus), Statistik, Riwayat
- ✅ C5. Admin: Dashboard, Monitoring, Detail anggota, Kelola program
- ✅ C6. Loading skeleton, empty/error state, 404, PWA manifest
- ✅ C7. Code splitting (halaman admin terpisah), tanpa Recharts/Radix

### Fase D — Integrasi & rilis
- ✅ D1. Backend menyajikan build SPA (`wwwroot`) + fallback route
- ✅ D2. Dockerfile multi-stage (`docker build -t habit-assic .`). 10 November 2026: build penuh berhasil (termasuk
  `dotnet restore`, yang sebelumnya gagal `NU1301` di jaringan kantor). Container diuji ke PostgreSQL lokal: health, SPA,
  header keamanan, WIB, sesi tetap valid setelah `docker restart` (key ring di volume).
- ✅ D3a. Uji end-to-end lokal: PostgreSQL 17 (Docker) + migrasi Prisma asli + data contoh, backend .NET nyata,
  cookie sesi uji, screenshot semua halaman (360–1280px, light & dark), tanpa overflow horizontal
- ⬜ D3b. Uji dengan DB Supabase dev & login Google sungguhan — **DB dev saat ini tidak bisa diakses**
  (`tenant/user … not found`; Prisma lama pun gagal), kemungkinan project dev di-pause/dihapus
- ✅ D3c. Uji ulang lokal setelah D6 (10 November 2026): `db:deploy` 3 migrasi + `db:seed` (2× → tetap 2 program),
  `DbMappingTests` lolos, backend ke DB lokal: 401/CSRF/403, submit → 201 lalu 409 `ALREADY_SUBMITTED`, `SELF_CHANGE`,
  export CSV (BOM, angka sesuai BR-6), audit `SUBMIT_ACTIVITY`/`EXPORT_CSV`
- ➡️ D4/D5. Hosting & redirect URI production → dirinci di **Fase E** (pola EventLy: Cloud Run)
- ✅ D6. Hapus kode Next.js lama (10 November 2026): `src/`, `tests/`, config Next/Vercel/ESLint/Playwright/Vitest root,
  skrip `vercel-build`/`smoke`. Skema dipindah ke `database/` (`schema.prisma` tanpa generator client, `migrations/` SQL
  tidak berubah, seed TypeScript → `seed.sql` idempoten). Root `package.json` kini hanya orkestrasi + Prisma CLI sebagai
  alat migrasi. Dokumen ARCHITECTURE/TESTING/DEPLOYMENT/README ditulis ulang untuk stack baru. Kode lama tetap ada di
  riwayat git (commit `59ef15c`). Dihapus sebelum D3b atas permintaan pemilik project.
- ✅ D7. E2E Playwright di-port (10 Desember 2026): folder `e2e/` (auth, member, admin, quality/axe), API .NET mode Production
  + SPA build + PostgreSQL lokal, login lewat cookie hasil `backend/tests/HabitAssic.TestSession` (tanpa endpoint login test).
  98 lolos, 16 sengaja dilewati di mobile; stabil di 2 putaran berturut-turut. Bug yang ditemukan & diperbaiki: **layar putih saat
  pindah halaman di Chrome terbaru** (`useEffect` mengembalikan Promise dari `window.scrollTo`), kontras teks kalender
  (hari belum tiba & sel Berjamaah) di bawah WCAG AA.

### Fase E — Persiapan deploy (pola project EventLy) · status: **E1–E8 (repo) ✅ 10 Desember 2026; E9–E20 menunggu pemilik project**

Acuan: `D:\Riko\EventLy` (`compose.yaml`, `Dockerfile` dengan argumen `migrate`, `.gcloudignore`, `deploy/prod.env.yaml`
di luar git, `docs/deployment-guide.md`). Keputusan pemilik project (10 November 2026): **sama seperti EventLy,
termasuk database**:

| Bagian | Sekarang (Next.js) | Target |
|---|---|---|
| Aplikasi | Vercel | **1 service Cloud Run, `asia-southeast1` (Singapura)**: API + SPA dalam 1 image |
| Database | Supabase **Tokyo** (`ap-northeast-1`) | **Neon PostgreSQL 18, AWS Singapore** (koneksi *direct*, pool kecil; pooled juga didukung) |
| Migrasi | `prisma migrate deploy` saat build Vercel | **Cloud Run Job** `habit-migrate` (image yang sama, argumen `migrate`) |
| Secret | Env Vercel | **Secret Manager** + service account `habit-run` |
| Image | — | **Artifact Registry** via `gcloud builds submit` |
| Konfigurasi non-secret | Env Vercel | `deploy/prod.env.yaml` (di luar git) |

Fakta yang memengaruhi rencana:
- Skema Neon dibuat dari migrasi yang sama, lalu **data dipindah** dari Supabase Tokyo (E17). Migrasi hanya memakai SQL
  PostgreSQL standar (RLS saja, tanpa role khusus Supabase); sudah terbukti jalan di PostgreSQL 17 biasa.
- Cloud Run **tidak punya disk persisten**, jadi key ring cookie tidak bisa disimpan di file. Tanpa E3, semua anggota
  ter-logout setiap deploy/scale.
- Neon Free **tidur saat idle** (bangun beberapa detik) dan Cloud Run `min-instances 0` punya cold start: request pertama
  pagi hari bisa lambat beberapa detik. Untuk asrama ini wajar; bisa diubah nanti (biaya).

**Biaya / project Google Cloud:** project itu sendiri gratis. Yang dihitung adalah pemakaian per **billing account**
(free allowance Cloud Run, Cloud Build, Artifact Registry ±0,5 GB, Secret Manager). Usulan: **project baru**
(mis. `habit-assic-prod`) yang ditautkan ke billing account yang sama dengan EventLy. Biaya tetap ≈ Rp 0 selama di bawah
allowance, dan secret/akses terpisah dari EventLy. Yang tetap butuh kartu kredit: billing aktif di Google Cloud.
Domain (opsional) berbayar tahunan. Wajib pasang **budget alert** (mis. USD 5).

**Perubahan di repo** (semua ✅ 10 Desember 2026)

| # | Task | Isi |
|---|---|---|
| ✅ E1 | `compose.yaml` (stack lokal) | `postgres:17-alpine` (+ healthcheck, volume) → `migrate` (sekali jalan) → `app` di `http://localhost:8080`. Nilai dari `.env`, default khusus lokal. |
| ✅ E2 | Perintah `migrate` di image | `dotnet HabitAssic.Api.dll migrate`: menerapkan `database/migrations/*/migration.sql` yang belum ada, **kompatibel dengan tabel `_prisma_migrations`** (checksum SHA-256 sama, satu transaksi per migrasi, advisory lock), lalu `seed.sql`, lalu exit. Folder `database/` disalin ke image. Prisma CLI tetap dipakai di laptop untuk *membuat* migrasi baru. |
| ✅ E3 | Key ring cookie di PostgreSQL | Tabel `data_protection_keys` (migrasi baru) + `PersistKeysToDbContext`. Sesi tetap valid lintas deploy & instance. Opsi folder tetap ada untuk Docker/VPS. |
| ✅ E4 | Health check | `/api/health` (proses, sudah ada) + `/api/health/ready` (cek DB) untuk uptime check. |
| ✅ E5 | File deploy | `.gcloudignore` (secret, `deploy/`, `docs/`, test, `node_modules`, `bin/obj` tidak ikut ke Cloud Build), `deploy/` di `.gitignore`. |
| ✅ E6 | Koneksi Neon | Connection string Npgsql *direct* (`Host=ep-….ap-southeast-1.aws.neon.tech;…;SSL Mode=Require`), sudah didukung `ConnectionStrings.ToNpgsql`. `Maximum Pool Size` kecil (mis. 5) × `--max-instances 2`. `DIRECT_URL` = koneksi yang sama. `.env.example` diperbarui. |
| ✅ E7 | `docs/DEPLOYMENT.md` | Ditulis ulang mengikuti struktur panduan EventLy: blocker sebelum rilis, biaya & budget alert, prasyarat, Neon, Google OAuth (redirect URI + client secret), Secret Manager + service account, konfigurasi, build, migrasi (Job), deploy service, domain, pemindahan data, rilis & rollback, pemantauan, hapus image lama. |
| ✅ E8 | CI (opsional) | **Keputusan: tetap pre-push hook (`npm run verify`), tanpa GitHub Actions** (pembatasan billing Actions). E2E dijalankan manual sebelum rilis (butuh PostgreSQL). Workflow ditambah hanya jika Actions bisa dipakai. |

**Langkah di Google Cloud & Neon (dikerjakan pemilik project, panduan di E7)**

| # | Langkah |
|---|---|
| ✅ E9 | Project GCP `habit-assic-prod` + billing (akun `evently`) + budget alert Rp 50.000 (10 Desember 2026); aktifkan API `run`, `artifactregistry`, `cloudbuild`, `secretmanager` |
| ✅ E10 | Neon: project `rough-salad-83643442`, branch `production`, **AWS Singapore**, PostgreSQL 18, database `neondb`; ditautkan dengan `neon init` + `neon deploy` (10 Desember 2026), skema + seed diterapkan dengan `migrate` |
| ✅ E11 | Secret: `habit-db` (Neon direct + `connection_limit=5`, untuk service & Job — 1 secret DB demi kuota Secret Manager yang dibagi dengan EventLy), `habit-google-secret`; service account `habit-run` dengan `secretAccessor` (10 Desember 2026) |
| ✅ E12 | Non-secret di `deploy/prod.env.yaml` (dibuat lokal, di luar Git): `AUTH_GOOGLE_ID`, `ADMIN_EMAILS`, `APP_TIMEZONE` |
| ✅ E13 | `gcloud builds submit` → Artifact Registry; `gcloud run jobs create/execute habit-migrate` (membuat skema di Neon) |
| ✅ E14 | `gcloud run deploy habit-assic --region asia-southeast1` (`--min-instances 0 --max-instances 2 --memory 512Mi`) |
| E15 | Google OAuth: redirect URI `https://<url-cloud-run atau domain>/api/auth/callback/google` (D5) |
| E16 | Domain (opsional): `gcloud beta run domain-mappings create` (gratis di Singapura) |

**Pemindahan data & cutover dari Vercel**

| # | Langkah |
|---|---|
| ✅ E17 | Saat jam sepi (setelah Subuh tidak ada laporan): backup penuh Supabase (`pg_dump`). Skema Neon dari Job (E13), lalu salin **data saja**: `pg_dump --data-only --schema=public --exclude-table=_prisma_migrations <supabase>` → `psql <neon>`. Cocokkan jumlah baris per tabel. |
| ✅ E18 | Uji Cloud Run + Neon dengan checklist M1–M8 (TESTING.md) memakai akun admin. |
| ✅ E19 | Matikan penulisan di Vercel (hapus deployment/ganti domain) **sebelum** salin data final, agar tidak ada laporan yang hilang di Supabase. Umumkan link baru; semua anggota **login ulang sekali** (format cookie berbeda dari Auth.js). |
| E20 | Setelah stabil ±1–2 minggu: hapus project Vercel, hapus redirect URI Vercel di Google, hapus `.env.production.local`; project Supabase dipertahankan sebagai cadangan, lalu dihapus. |

**Verifikasi E1–E8 (10 Desember 2026)**

| Cek | Hasil |
|---|---|
| `migrate` vs Prisma | DB lama (3 migrasi Prisma) → hanya migrasi baru diterapkan; jalan ulang → "up to date"; DB kosong → 4 migrasi + seed, lalu `prisma migrate status` "up to date" dengan checksum identik |
| Migrasi gagal | Pesan "Migration failed, rolled back", exit 1, tidak ada tabel/baris `_prisma_migrations` yang tertinggal |
| `docker compose up --build` | PostgreSQL → migrate (4 migrasi + seed) → app; `/api/health/ready` 200, SPA 200, `/api/auth/login` 302 ke Google, log bersih |
| Key ring di DB | Setelah `--force-recreate` tetap 1 key (sesi tidak hilang) |
| `dotnet test` | 59 lolos (+6 `ConnectionStringTests`: Neon/Supabase/Npgsql, GSS mati default) |
| `prisma migrate diff` (schema ↔ migrasi) | Tidak ada perbedaan |
| Cloud Run (10 Desember 2026) | Image `d5fca82` via Cloud Build (83 file, 1m28s); Job `habit-migrate` sukses ("up to date", seed, exit 0); service `habit-assic` di `https://habit-assic-667971944575.asia-southeast1.run.app`: health/ready 200, 401 + HSTS/X-Frame-Options/nosniff, login 302 dengan `redirect_uri` https, cookie `secure; samesite=lax; httponly`, SPA 200 |
| Login Google di Cloud Run (10 Desember 2026) | OAuth client lama milik project yang tidak terjangkau akun gcloud; dibuat client web baru khusus Cloud Run (redirect URI `https://habit-assic-667971944575.asia-southeast1.run.app/api/auth/callback/google`), `habit-google-secret` v2 + `AUTH_GOOGLE_ID` baru, revisi `00002`. Login admin berhasil (D3b sebagian). `.env` lokal tetap memakai client lama (localhost) |
| Salin data **uji coba** (10 Desember 2026, 09.22 WIB; Vercel masih aktif) | Sumber: Supabase production Tokyo (PostgreSQL 17.6). Backup penuh + dump data di luar repo. Neon: TRUNCATE + muat data dalam satu transaksi. users 12 · accounts 12 · programs 2 · activities 505 · logs 532 — jumlah & checksum isi identik; pemilik project mencocokkan data di Cloud Run: cocok. Saat cutover (E19) langkah ini diulang setelah Vercel berhenti menerima laporan |
| **Cutover** (10 Desember 2026, ±09.47–10.00 WIB) | Git project Vercel diputus (`vercel git disconnect`); Vercel → halaman pemeliharaan (GET 200, POST 405 = tidak ada laporan baru ke Supabase); backup penuh + dump data Supabase; Neon: TRUNCATE + muat dalam satu transaksi; users 12 · accounts 12 · programs 2 · activities 505 · logs 533 — jumlah & checksum identik; Vercel → redirect 307 semua path + query ke Cloud Run (`rikoaderinanda-habit-assic.vercel.app/dashboard` → `…run.app/dashboard` 200). Runbook: `deploy/vercel-cutover/README.md` (di luar Git). Sisa: E20 setelah 1–2 minggu |
| Neon `production` (10 Desember 2026) | `migrate` lewat koneksi direct: 4 migrasi + seed, jalan ulang "up to date", `prisma migrate status` up to date. App lewat pooler: `/api/health/ready` 200, login 302 ke Google, SPA 200; key ring tertulis di Neon. `dotnet test` 62 lolos (+3 test pooler Neon) |

### Hasil verifikasi (15 Oktober 2026)

| Cek | Hasil |
|---|---|
| `dotnet test` | 53 test lolos (port test unit lama: statistik, streak, jadwal, mushaf/khatam, monitoring, CSV, redirect aman, WIB) |
| `DbMappingTests` (opt-in `HABIT_DB_TESTS=1`) | Lolos terhadap skema hasil `prisma migrate deploy` |
| `npm --prefix frontend test` / typecheck / prettier | Lolos |
| `npm run verify` (pre-push) | Lolos (`verify:web` + `verify:api`; sejak D6 tanpa stack lama) |
| Endpoint manual | 401/403/CSRF 403, duplikat → `ALREADY_SUBMITTED`, jadwal → `PROGRAM_CLOSED`, validasi per field, `SELF_CHANGE`, CSV ber-BOM, audit log tertulis |
| Bundle | JS awal 117 kB gzip (React + Router + Query + app); halaman admin dimuat terpisah (2–3 kB gzip per halaman) |

Bug yang ditemukan & diperbaiki saat verifikasi: translator enum Npgsql dibuat ulang per `DbContext` →
EF membangun service provider baru tiap request (error setelah ±20 request); tabel aksesibilitas chart
menyebabkan scroll horizontal di mobile; kolom nama tabel monitoring terlalu sempit.

## 3. Peta endpoint API

| Method | Path | Akses | Pengganti |
|---|---|---|---|
| GET | `/api/auth/login?returnUrl=` | Publik | `signIn("google")` |
| GET | `/api/auth/callback/google` | Publik | callback Auth.js (URI sama) |
| POST | `/api/auth/logout` | Login | `signOut()` |
| GET | `/api/me` | Login | `getCurrentUser()` |
| GET | `/api/home` | Login | `/dashboard` |
| GET | `/api/programs/active` | Login | `/dashboard/report` |
| GET | `/api/report/{slug}` | Login | `/dashboard/report/[slug]` |
| POST | `/api/activities` | Login | `submitActivityAction` / `submitTadarusAction` |
| GET | `/api/me/overview?program=&month=` | Login | `/dashboard/stats`, `/dashboard/history` |
| GET | `/api/admin/dashboard?program=` | Admin | `/admin/dashboard` |
| GET | `/api/admin/members?program=&month=&q=&sort=&dir=&page=&status=` | Admin | `/admin/members` |
| GET | `/api/admin/members/{id}?program=&month=` | Admin | `/admin/members/[id]` |
| PATCH | `/api/admin/members/{id}/role` · `/active` | Admin | `setMemberRoleAction` / `setMemberActiveAction` |
| GET/POST | `/api/admin/programs` | Admin | `/admin/programs`, `createProgramAction` |
| PUT | `/api/admin/programs/{id}` | Admin | `updateProgramAction` |
| PATCH | `/api/admin/programs/{id}/active` | Admin | `setProgramActiveAction` |
| GET | `/api/admin/export?…` | Admin | `/api/admin/export` |

## 4. Perubahan UI/UX

| Area | Sebelum | Sesudah |
|---|---|---|
| Bobot | Radix + Recharts + shadcn (~JS besar) | Komponen sendiri; `<select>`/`<dialog>` native; chart CSS/SVG; admin di-lazy-load |
| Visual | Gradient hero + pola islami di banyak tempat, bayangan | Permukaan netral, border 1px tipis, aksen hijau seperlunya, tanpa bayangan berat |
| Tema | Light saja | Light / Dark / Sistem |
| Beranda | Kartu besar bertumpuk | Sapaan ringkas + kartu "Hari ini" per program dengan 1 aksi utama + ringkasan bulan kompak |
| Lapor Subuh | Radio + tombol | Dua kartu pilihan besar (Berjamaah / Sendiri), satu ketukan pilih, tombol kirim tetap |
| Tadarus | Select Radix | Select native (picker bawaan HP), isi cepat (+10 ayat / akhir surah / akhir juz) tetap |
| Navigasi | Bottom nav + sidebar | Sama, lebih ramping; indikator aktif berbentuk pill |
| Data | Render server tiap navigasi | Cache TanStack Query → pindah tab instan, revalidasi di latar |

## 5. Menjalankan (dev)

```bash
npm install && npm run setup   # Prisma CLI + hook, dependensi frontend, dotnet restore
npm run dev:api                # backend  http://localhost:5080
npm run dev:web                # frontend http://localhost:3000 (proxy /api → :5080)
```

Port 3000 dipertahankan agar redirect URI Google yang sudah terdaftar tetap berlaku.

Konfigurasi backend lewat env (nama sama seperti sebelumnya): `DATABASE_URL`, `AUTH_GOOGLE_ID`,
`AUTH_GOOGLE_SECRET`, `ADMIN_EMAILS`, `APP_TIMEZONE`, opsional `DATA_PROTECTION_KEYS_PATH`.
`DATABASE_URL` boleh format URL `postgresql://…` (dikonversi otomatis) atau connection string Npgsql.
