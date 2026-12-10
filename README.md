# Habit Assic

Aplikasi web mobile-first untuk monitoring program ibadah anggota asrama (**Subuh Berjamaah**, **Tadarus Qur'an**, …).
Dirancang sebagai *program management system* agar program lain (Tahajud, Puasa, Kajian, dll.) bisa ditambahkan tanpa mengubah skema.

**Stack:** React 19 + Vite · React Router · TanStack Query · Tailwind CSS 4 · ASP.NET Core (.NET 10) Minimal API ·
EF Core 10 + Npgsql · PostgreSQL (Supabase) · Google OAuth (cookie) · Docker

Arsitektur, ERD, dan aturan bisnis: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Pengujian: [docs/TESTING.md](docs/TESTING.md) ·
Deploy: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) · Riwayat migrasi dari Next.js: [docs/REFACTOR_PLAN.md](docs/REFACTOR_PLAN.md).

## Struktur

```text
asramamonitoring/
├─ backend/            # ASP.NET Core .NET 10 — API + menyajikan SPA (HabitAssic.slnx)
│  ├─ src/HabitAssic.Api/
│  └─ tests/HabitAssic.Tests/ (+ HabitAssic.TestSession: alat cookie uji E2E)
├─ frontend/           # React + Vite SPA (build → backend/src/HabitAssic.Api/wwwroot)
├─ database/           # skema PostgreSQL: schema.prisma + migrations/ (SQL) + seed.sql
├─ e2e/                # Playwright end-to-end (stack nyata + PostgreSQL lokal)
├─ docs/
├─ Dockerfile          # 1 image: API + SPA statis
└─ package.json        # skrip orkestrasi (dev, verify, migrasi DB)
```

## Menjalankan (development)

Prasyarat: **.NET SDK 10**, **Node.js 24**, dan `.env` di root (salin dari [.env.example](.env.example)).

```bash
npm install            # Prisma CLI (alat migrasi) + aktifkan pre-push hook
npm run setup          # npm install frontend + dotnet restore backend
npm run db:deploy      # terapkan migrasi ke DATABASE_URL (sekali / setiap ada migrasi baru)
npm run db:seed        # data master program (idempoten)

npm run dev:api        # backend  → http://localhost:5080 (membaca .env root saat Development)
npm run dev:web        # frontend → http://localhost:3000 (proxy /api → :5080)
```

Buka `http://localhost:3000`. Port 3000 dipertahankan agar redirect URI Google yang sudah terdaftar
(`http://localhost:3000/api/auth/callback/google`) tetap berlaku.

## Scripts (root)

| Script | Fungsi |
|---|---|
| `npm run setup` | Install dependensi frontend + `dotnet restore` |
| `npm run dev:api` / `dev:web` | Dev server backend (:5080) / frontend (:3000) |
| `npm run build:web` | Build SPA ke `backend/src/HabitAssic.Api/wwwroot` |
| `npm run test:api` / `test:web` | xUnit backend / Vitest frontend |
| `npm run test:e2e` | Playwright end-to-end (butuh `E2E_DATABASE_URL`, lihat [docs/TESTING.md](docs/TESTING.md)) |
| `npm run verify` | Typecheck + test + format frontend, lalu `dotnet test` (dijalankan pre-push hook) |
| `npm run db:migrate -- --name <nama>` | Membuat & menerapkan migrasi baru (database dev) |
| `npm run db:deploy` | Menerapkan migrasi (production) |
| `npm run db:status` | Status migrasi |
| `npm run db:seed` | Seed program master (`database/seed.sql`, idempoten) |
| `npm run db:migrate:app` | Migrasi + seed lewat perintah `migrate` aplikasi (sama dengan Job production, tanpa Prisma) |

Di dalam `frontend/`: `npm run dev | build | typecheck | test | format`.
Di dalam `backend/`: `dotnet build | test | run --project src/HabitAssic.Api`.

## Build & deploy

```bash
docker compose up --build   # PostgreSQL → migrate → app di http://localhost:8080 (stack production lokal)
```

Satu image menyajikan API (`/api/*`) dan SPA (semua route lain). Image yang sama menjalankan migrasi
(`dotnet HabitAssic.Api.dll migrate`: migrasi `database/migrations` + seed, kompatibel dengan `_prisma_migrations`).
Key ring cookie disimpan di PostgreSQL, jadi container tidak butuh volume.

Production: **Cloud Run** (`asia-southeast1`) + **Neon** + Secret Manager, migrasi sebagai Cloud Run Job.
Langkah lengkap: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Setiap `git push` menjalankan **pre-push hook** lokal (`npm run verify`); push dibatalkan kalau gagal. Sengaja tanpa
GitHub Actions (pembatasan billing); E2E dijalankan manual sebelum rilis.
