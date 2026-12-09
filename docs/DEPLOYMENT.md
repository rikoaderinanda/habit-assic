# Habit Assic — Panduan Deployment

> Target: **1 container Docker** (ASP.NET Core .NET 10 + SPA React) + **Supabase PostgreSQL** + **Google OAuth**.
> Hosting container belum ditetapkan (REFACTOR_PLAN D4). Pilihan yang cocok: Azure App Service (Linux container),
> Render, Fly.io, Railway, atau VPS dengan Docker — pilih region **Singapura** agar dekat dengan database.

```mermaid
flowchart LR
    U["📱 Anggota & Admin"] -- HTTPS --> C["Container habit-assic<br/>API /api/* + SPA"]
    C -- "OAuth" --> G["Google"]
    C -- "DATABASE_URL · pooler :6543" --> S[("Supabase PostgreSQL<br/>ap-southeast-1 (Singapura)")]
    C -. "volume persisten" .-> K["/data/keys<br/>(key ring cookie)"]
    M["npm run db:deploy + db:seed<br/>(lokal / CI, sebelum rilis)"] -- "DIRECT_URL · :5432" --> S
```

## Daftar isi

1. [Prasyarat](#1-prasyarat)
2. [Supabase production](#2-supabase-production)
3. [Migrasi database](#3-migrasi-database)
4. [Build image](#4-build-image)
5. [Jalankan container & environment variables](#5-jalankan-container--environment-variables)
6. [Google OAuth untuk domain production](#6-google-oauth-untuk-domain-production)
7. [Verifikasi](#7-verifikasi)
8. [Buka aplikasi untuk semua anggota](#8-buka-aplikasi-untuk-semua-anggota)
9. [Operasional sehari-hari](#9-operasional-sehari-hari)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Prasyarat

| Kebutuhan | Kegunaan |
|---|---|
| Supabase | Database PostgreSQL |
| Google Cloud (OAuth client) | Login Google |
| Hosting container + **volume persisten** | Menjalankan image & menyimpan key ring cookie |
| Node.js 24 + .NET SDK 10 (lokal/CI) | Build & migrasi |

## 2. Supabase production

Gunakan **project terpisah** dari development.

1. https://supabase.com/dashboard → **New project** → nama `habit-assic-prod`, password yang hanya huruf & angka
   (menghindari masalah URL-encoding), region **Southeast Asia (Singapore)**.
2. **Connect** → tab **ORMs** → **Prisma**. Ambil dua connection string:

   | Nama di Supabase | Port | Dipakai sebagai |
   |---|---|---|
   | **Transaction pooler** | 6543 | `DATABASE_URL` (container), tambahkan `?pgbouncer=true&connection_limit=5` |
   | **Session pooler** | 5432 | `DIRECT_URL` (hanya untuk migrasi) |

   > Jangan pakai *Direct connection* (`db.<ref>.supabase.co`): di paket Free hanya IPv6.

## 3. Migrasi database

Tabel dibuat oleh migrasi SQL di `database/migrations` (lihat ARCHITECTURE §5). Jalankan dari komputer lokal atau CI
dengan `.env` (atau env var) berisi `DATABASE_URL` & `DIRECT_URL` **production**:

```bash
npm install
npm run db:deploy   # menerapkan migrasi yang belum ada (aman diulang)
npm run db:seed     # program master Subuh Berjamaah & Tadarus Qur'an (idempoten)
npm run db:status   # harus: "Database schema is up to date"
```

Database yang sebelumnya dipakai aplikasi Next.js **tidak perlu diubah**: skema dan riwayat migrasinya sama.

## 4. Build image

```bash
docker build -t habit-assic .
```

Dockerfile multi-stage: (1) build SPA dengan Node, (2) `dotnet publish`, (3) image runtime `aspnet:10.0` berisi API + `wwwroot`.

> Jaringan kantor dengan inspeksi TLS bisa membuat `dotnet restore` di dalam Docker gagal (`NU1301 UntrustedRoot`).
> Build dari CI/hosting atau jaringan tanpa inspeksi TLS.

## 5. Jalankan container & environment variables

```bash
docker run -d -p 8080:8080 --env-file .env.production -v habit-keys:/data/keys --name habit-assic habit-assic
```

| Variable | Wajib | Nilai |
|---|---|---|
| `DATABASE_URL` | ✅ | Transaction pooler 6543 project **prod** |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | ✅ | OAuth client Google |
| `ADMIN_EMAILS` | ✅ | Email admin awal, dipisah koma |
| `APP_TIMEZONE` | opsional | Default `Asia/Jakarta` (sudah di-set di image) |
| `DATA_PROTECTION_KEYS_PATH` | sudah di-set | `/data/keys` — **mount volume persisten** di sini |
| `ASPNETCORE_HTTP_PORTS` | sudah di-set | `8080` |

Catatan:
- **Volume `/data/keys` wajib persisten.** Tanpa itu setiap restart/redeploy membuat semua anggota ter-logout.
  Bila menjalankan lebih dari satu instance, semua instance harus berbagi folder key ring yang sama.
- Container mempercayai header `X-Forwarded-Proto/For` dari proxy hosting (HTTPS diterminasi di proxy).
  Pastikan aplikasi hanya bisa diakses lewat proxy tersebut.
- Health check: `GET /api/health` → `200 {"status":"ok"}`.

## 6. Google OAuth untuk domain production

1. https://console.cloud.google.com → **Google Auth Platform** → **Clients** → client web aplikasi.
2. **Authorized JavaScript origins** → `https://<domain-anda>`
3. **Authorized redirect URIs** → `https://<domain-anda>/api/auth/callback/google`
4. **Save**. Biarkan URI `http://localhost:3000/...` tetap ada untuk development.

> Perubahan di Google kadang baru berlaku setelah beberapa menit. `redirect_uri_mismatch` → tunggu lalu coba lagi.

## 7. Verifikasi

```bash
curl -i https://<domain>/api/health   # 200
curl -i https://<domain>/api/me       # 401 + header keamanan (X-Frame-Options: DENY, nosniff, HSTS)
```

Lalu jalankan checklist manual M1–M8 di [TESTING.md](TESTING.md).

## 8. Buka aplikasi untuk semua anggota

Selama status app Google masih **Testing**, hanya *test user* yang bisa login.

1. Google Cloud → **Google Auth Platform** → **Audience** → **Publish app**.
2. Scope yang dipakai hanya `openid`, `email`, `profile` → **tanpa review Google**.
3. **Jangan upload logo** di halaman Branding (memicu verifikasi brand berhari-hari).
4. Bagikan link. Anggota otomatis terdaftar sebagai **USER** saat login pertama.

Menambah admin: login sebagai admin → **Anggota** → buka anggota → **Jadikan admin**.

## 9. Operasional sehari-hari

### Rilis perubahan

1. `git push` (pre-push hook menjalankan `npm run verify`).
2. Bila ada migrasi baru: `npm run db:deploy` ke production **sebelum** container baru jalan.
3. Build & deploy image baru (manual atau lewat pipeline hosting).

### Mengubah struktur database

1. Ubah `database/schema.prisma`.
2. Lokal (DB dev): `npm run db:migrate -- --name deskripsi_perubahan` → folder baru di `database/migrations/`.
3. Sesuaikan `backend/src/HabitAssic.Api/Domain/Entities.cs` & `Data/AppDbContext.cs`, jalankan
   `HABIT_DB_TESTS=1 dotnet test backend/HabitAssic.slnx`.
4. Commit **termasuk folder migrasi**.

> Migrasi hanya maju. Untuk membatalkan, buat migrasi baru yang membalik perubahan.

### Rollback

Deploy ulang image versi sebelumnya. Database **tidak** ikut mundur; aman selama kode lama cocok dengan skema terbaru.

### Backup

- Admin bisa **Export CSV** kapan saja.
- Backup penuh: `pg_dump "<DIRECT_URL production>" --schema=public --no-owner --file=habit-backup-$(date +%F).sql`

### Rotasi secret

- Hapus isi volume key ring → semua anggota ter-logout (data aman).
- Password database diganti → perbarui `DATABASE_URL` (container) & `DIRECT_URL` (migrasi) → restart.

## 10. Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Error 400: redirect_uri_mismatch` | Domain belum/salah didaftarkan | §6, persis `https://<domain>/api/auth/callback/google` |
| Redirect URI Google berisi `http://` | Proxy tidak mengirim `X-Forwarded-Proto` | Aktifkan forwarded headers di hosting |
| "Access blocked: app has not completed verification" | App masih *Testing* | §8 Publish app |
| Login kembali ke `/login?error=Configuration` | DB tidak terjangkau atau `AUTH_GOOGLE_*` salah | Cek log container |
| Container gagal start dengan pesan env | Variabel wajib kosong | Isi sesuai §5 |
| Semua orang ter-logout setiap deploy | `/data/keys` tidak persisten | Mount volume |
| `prepared statement "s0" already exists` | `DATABASE_URL` tanpa `pgbouncer=true` | Tambahkan `?pgbouncer=true&connection_limit=5` |
| `db:deploy` timeout (`P1001`) | `DIRECT_URL` memakai 6543 atau alamat Direct IPv6 | Gunakan **Session pooler 5432** |
| DB tidak terjangkau setelah libur | Project Supabase Free ter-pause | Dashboard Supabase → **Restore project** |
| Tanggal laporan salah hari | `APP_TIMEZONE` diubah | Kembalikan ke `Asia/Jakarta` |
