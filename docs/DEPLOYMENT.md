# Habit Assic — Panduan Deployment

> Target: **1 service Cloud Run di Singapura** (`asia-southeast1`; API + SPA dalam 1 image), **Neon PostgreSQL**
> (AWS Singapore), **Secret Manager** untuk secret, migrasi sebagai **Cloud Run Job**. Pola sama dengan project EventLy.
> Ditulis 10 Desember 2026 (REFACTOR_PLAN Fase E). Tampilan konsol Google/Neon bisa berubah — sesuaikan.
>
> Production saat ini masih aplikasi **Next.js lama di Vercel + Supabase Tokyo** sampai cutover di §13.

```mermaid
flowchart LR
    U["📱 Anggota & Admin"] -- HTTPS --> R["Cloud Run: habit-assic<br/>API /api/* + SPA<br/>asia-southeast1"]
    R -- OAuth --> G["Google"]
    R -- "DATABASE_URL (secret)" --> N[("Neon PostgreSQL<br/>AWS Singapore")]
    J["Cloud Run Job: habit-migrate<br/>(image sama, argumen migrate)"] --> N
    B["gcloud builds submit"] --> A["Artifact Registry"] --> R & J
```

## Daftar isi

0. [Baca dulu: yang harus beres sebelum rilis](#0-baca-dulu-yang-harus-beres-sebelum-rilis)
1. [Biaya](#1-biaya)
2. [Yang dibutuhkan](#2-yang-dibutuhkan)
3. [Database: Neon](#3-database-neon)
4. [Login Google](#4-login-google)
5. [Secret & service account](#5-secret--service-account)
6. [Konfigurasi](#6-konfigurasi)
7. [Build image](#7-build-image)
8. [Migrasi database (Cloud Run Job)](#8-migrasi-database-cloud-run-job)
9. [Deploy service](#9-deploy-service)
10. [Domain (opsional)](#10-domain-opsional)
11. [Verifikasi](#11-verifikasi)
12. [Buka aplikasi untuk semua anggota](#12-buka-aplikasi-untuk-semua-anggota)
13. [Pindah dari Vercel + Supabase (sekali saja)](#13-pindah-dari-vercel--supabase-sekali-saja)
14. [Operasional: rilis, rollback, backup](#14-operasional-rilis-rollback-backup)
15. [Pemantauan](#15-pemantauan)
16. [Menjalankan stack production secara lokal](#16-menjalankan-stack-production-secara-lokal)
17. [Troubleshooting](#17-troubleshooting)

---

## 0. Baca dulu: yang harus beres sebelum rilis

| # | Item | Kenapa | Status |
|---|---|---|---|
| B1 | Uji login Google sungguhan (REFACTOR_PLAN D3b) | E2E memakai cookie uji; alur Google asli (callback, akun baru, `ADMIN_EMAILS`) belum pernah dicoba di stack baru | Lakukan di URL Cloud Run **sebelum** cutover (§11) |
| B2 | Backup | Neon Free menyimpan riwayat restore yang pendek | Ambil `pg_dump` sebelum cutover dan sebelum migrasi yang mengubah data (§14) |
| B3 | Login ulang semua anggota | Format cookie .NET berbeda dari Auth.js: sesi lama tidak terbaca | Umumkan saat cutover (§13) |
| B4 | Domain | Opsional. URL `*.run.app` sudah HTTPS dan cukup untuk login Google | Putuskan sebelum mengumumkan link |

Jangan pernah deploy dengan `ASPNETCORE_ENVIRONMENT=Development` ke URL publik (cookie tanpa flag `Secure`).

## 1. Biaya

Harga dan kuota gratis bisa berubah; cek halaman harga masing-masing. Perkiraan per Desember 2026:

| Bagian | Gratis? | Catatan |
|---|---|---|
| Akun Google Cloud | Butuh **kartu kredit** | Billing harus aktif walau pemakaian di bawah kuota gratis |
| Cloud Run | Kuota gratis bulanan (per billing account) | Cukup untuk asrama dengan `--min-instances 0`. `--min-instances 1` (tanpa cold start) **berbayar** |
| Cloud Build | Menit build gratis | Rilis sesekali muat |
| Artifact Registry | ±0,5 GB gratis | 1 image ±250 MB: hapus image lama (§15) |
| Secret Manager | Gratis untuk beberapa secret | Habit Assic memakai 2 |
| Domain mapping | Gratis di Singapura | Alasan memilih `asia-southeast1` |
| Neon | Paket Free | Storage kecil (±0,5 GB, jauh di atas kebutuhan), **tidur saat idle** (bangun beberapa detik), riwayat restore pendek |
| Google OAuth | Gratis | |
| Domain | **Berbayar** tahunan | Opsional |

**Usulan:** project GCP baru `habit-assic-prod`, ditautkan ke billing account yang sama dengan EventLy. Kuota gratis
dihitung per billing account; secret dan akses tetap terpisah. Perkiraan ≈ Rp 0/bulan.

Pasang **budget alert** lebih dulu: Google Cloud Console → *Billing → Budgets & alerts* → mis. USD 5, email di 50%, 90%, 100%.

## 2. Yang dibutuhkan

| Akun / alat | Untuk |
|---|---|
| Project Google Cloud dengan billing + [`gcloud` CLI](https://cloud.google.com/sdk/docs/install) | Cloud Run, Cloud Build, Artifact Registry, Secret Manager |
| OAuth client Google yang sudah dipakai sekarang | Login (client id & secret yang sama, redirect URI ditambah) |
| [Neon](https://neon.tech) + CLI `neon` (`npm i -g neon`) | PostgreSQL |
| Docker (laptop) | `pg_dump`/`psql` versi 18 untuk pemindahan data (§13) |

Nilai yang dipakai di bawah (sesuaikan):

```bash
PROJECT=habit-assic-prod         # id project Google Cloud
REGION=asia-southeast1           # Singapura: domain mapping gratis, satu kota dengan Neon
REPO=habit-assic                 # repository Artifact Registry
IMAGE=$REGION-docker.pkg.dev/$PROJECT/$REPO/habit-assic
SA=habit-run@$PROJECT.iam.gserviceaccount.com
```

## 3. Database: Neon

Project Neon sudah dibuat dan ditautkan ke repo (10 Desember 2026): project `rough-salad-83643442`, branch
**`production`**, region **AWS Asia Pacific (Singapore)**, PostgreSQL **18**, database `neondb` (role `neondb_owner`).
Skema + seed sudah diterapkan dengan perintah `migrate` (4 migrasi). Repo memuat `neon.ts` (policy branch) dan `.neon`
(link lokal, di-ignore Git).

Neon memberi dua koneksi ke database yang sama — keduanya dipakai:

| Koneksi | Host | Untuk | Variable |
|---|---|---|---|
| **Pooled** | `ep-…-pooler.c-5.ap-southeast-1.aws.neon.tech` | Aplikasi (query biasa) | `DATABASE_URL` |
| **Direct** | `ep-….c-5.ap-southeast-1.aws.neon.tech` | Migrasi (advisory lock, DDL), `pg_dump`/`psql` | `DATABASE_URL_UNPOOLED` |

Ambil keduanya dengan `neon env pull` (menulis ke `.env`) atau Neon Console → **Connect** (centang/lepas
*Connection pooling*). Format URL Neon (`postgresql://…?sslmode=require&channel_binding=require`) diterima apa adanya.
Aplikasi mengenali host Neon: SSL selalu wajib, dan untuk host `-pooler` (PgBouncer mode transaksi) prepared statement
dimatikan otomatis. Batasi pool per instance dengan menambah `&connection_limit=5` (atau `Maximum Pool Size=5` pada
format Npgsql).

Di Cloud Run, Habit Assic memakai **satu** koneksi *direct* (+ `connection_limit=5`) untuk service dan Job migrasi
(§5), supaya cukup 1 secret database. Lokal, `.env` hasil `neon env pull` memakai pooled untuk aplikasi dan direct
untuk migrasi; keduanya didukung.

Biarkan *instant restore* aktif; catat berapa lama riwayat yang disimpan paket Anda (B2).

**Development lokal:** `.env` hasil `neon env pull` menunjuk ke branch `production`. Sebelum ada data asli itu tidak
masalah; setelah cutover, kerjakan di branch terpisah: `neon checkout dev --create` (otomatis kedaluwarsa 7 hari sesuai
`neon.ts`). E2E selalu memakai PostgreSQL lokal, tidak pernah Neon.

## 4. Login Google

Pakai OAuth client yang sudah ada (Google Cloud Console → **Google Auth Platform** → **Clients** → client web).

1. **Authorized redirect URIs** → tambahkan `https://<url-cloud-run>/api/auth/callback/google` setelah §9 memberi URL-nya,
   lalu `https://<domain>/api/auth/callback/google` bila memakai domain (§10).
2. **Authorized JavaScript origins** → origin yang sama (`https://<url-cloud-run>`, `https://<domain>`).
3. Biarkan URI lama (Vercel, `http://localhost:3000/...`) sampai cutover selesai; hapus URI Vercel setelah §13 langkah 8.

> Perubahan di Google kadang baru berlaku beberapa menit kemudian. `redirect_uri_mismatch` → tunggu, coba lagi.

## 5. Secret & service account

Secret disimpan di Secret Manager — tidak pernah di image, file compose, atau Git.

```bash
gcloud config set project $PROJECT
gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  secretmanager.googleapis.com

# 1 secret database: koneksi *direct* (tanpa -pooler) untuk service dan Job migrasi sekaligus — hemat kuota
# Secret Manager (dibagi dengan EventLy). Pool kecil: 5 koneksi × maksimal 2 instance = 10 koneksi.
printf '%s' 'postgresql://neondb_owner:…@ep-….c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require&connection_limit=5' \
  | gcloud secrets create habit-db --data-file=-
printf '%s' '<client secret Google>' | gcloud secrets create habit-google-secret --data-file=-

gcloud iam service-accounts create habit-run
for s in habit-db habit-google-secret; do
  gcloud secrets add-iam-policy-binding $s --member=serviceAccount:$SA --role=roles/secretmanager.secretAccessor
done
```

> `printf '%s'` (bukan `echo`) agar tidak ada newline di ujung secret.

## 6. Konfigurasi

| Variable | Nilai production | Sumber |
|---|---|---|
| `DATABASE_URL` | Koneksi Neon **direct** + `connection_limit=5` (§3) — service & Job | secret `habit-db` |
| `AUTH_GOOGLE_SECRET` | Client secret OAuth | secret `habit-google-secret` |
| `AUTH_GOOGLE_ID` | Client id OAuth (publik) | `deploy/prod.env.yaml` |
| `ADMIN_EMAILS` | Email Google admin awal, dipisah koma | `deploy/prod.env.yaml` |
| `APP_TIMEZONE` | `Asia/Jakarta` (default image) | `deploy/prod.env.yaml` |
| `ASPNETCORE_ENVIRONMENT` | `Production` (default) | `deploy/prod.env.yaml` |
| `DATA_PROTECTION_KEYS_PATH` | **Jangan di-set** | Key ring cookie disimpan di tabel `data_protection_keys` |

Nilai non-secret di file `deploy/prod.env.yaml` (folder `deploy/` ada di `.gitignore` dan `.gcloudignore`):

```yaml
# Production settings that are not secrets (secrets live in Secret Manager). Never commit.
ASPNETCORE_ENVIRONMENT: Production
AUTH_GOOGLE_ID: "1234-abc.apps.googleusercontent.com"
ADMIN_EMAILS: "pengurus@gmail.com"
APP_TIMEZONE: Asia/Jakarta
```

```bash
SECRETS=DATABASE_URL=habit-db:latest,AUTH_GOOGLE_SECRET=habit-google-secret:latest
JOB_SECRETS=DATABASE_URL=habit-db:latest     # Job migrasi hanya butuh database
```

Catatan:
- Aplikasi gagal start dengan daftar error yang jelas bila variabel wajib kosong (lihat log revisi).
- Cloud Run mengirim `X-Forwarded-Proto: https`; aplikasi memercayainya sehingga redirect URI Google memakai `https://`.

## 7. Build image

`Dockerfile` di root membangun SPA dan API menjadi 1 image (beserta `database/migrations` + `seed.sql` untuk perintah `migrate`).

```bash
npm run verify                       # test dulu (juga dijalankan pre-push hook)
gcloud artifacts repositories create $REPO --repository-format=docker --location=$REGION   # sekali saja
TAG=$(git rev-parse --short HEAD)
gcloud builds submit --tag $IMAGE:$TAG .
```

`.gcloudignore` memastikan `.env*`, `deploy/`, test, `node_modules`, `bin/obj` tidak ikut terunggah ke Cloud Build.

## 8. Migrasi database (Cloud Run Job)

Aplikasi tidak pernah mengubah skema saat start. Job menjalankan `dotnet HabitAssic.Api.dll migrate`, yang:

- menerapkan migrasi di `database/migrations` yang belum ada, **satu transaksi per migrasi** (gagal = tidak ada yang berubah),
- mencatatnya di tabel `_prisma_migrations` (checksum sama dengan Prisma, jadi `npx prisma migrate status` tetap akurat),
- memakai advisory lock (dua Job tidak bisa jalan bersamaan) — karena itu butuh koneksi **direct**: perintah ini membaca
  `DATABASE_URL_UNPOOLED`, lalu `DIRECT_URL`, lalu `DATABASE_URL`,
- lalu menjalankan `database/seed.sql` (idempoten: hanya menambah program master yang belum ada), dan keluar.

```bash
# pertama kali
gcloud run jobs create habit-migrate --image $IMAGE:$TAG --region $REGION --args migrate \
  --service-account $SA --env-vars-file deploy/prod.env.yaml --set-secrets "$JOB_SECRETS" \
  --max-retries 0 --task-timeout 600

# setiap rilis (sebelum deploy service)
gcloud run jobs update habit-migrate --image $IMAGE:$TAG --region $REGION
gcloud run jobs execute habit-migrate --region $REGION --wait
```

Log Job (Cloud Run → Jobs → habit-migrate → Logs) menampilkan host database tujuan, migrasi yang diterapkan, dan seed.
Migrasi hanya maju; periksa folder migrasi baru sebelum rilis, dan ambil backup bila migrasi mengubah/menghapus data.

## 9. Deploy service

```bash
gcloud run deploy habit-assic --image $IMAGE:$TAG --region $REGION \
  --service-account $SA --env-vars-file deploy/prod.env.yaml --set-secrets "$SECRETS" \
  --allow-unauthenticated --port 8080 \
  --cpu 1 --memory 512Mi --cpu-boost \
  --min-instances 0 --max-instances 2 \
  --concurrency 80 --timeout 60
```

- **`--min-instances 0`:** gratis, tapi request pertama setelah sepi menunggu cold start + Neon bangun (beberapa detik).
  Wajar untuk asrama; `--min-instances 1` menghilangkannya dengan biaya instance yang selalu menyala.
- **`--max-instances 2`:** × `connection_limit=5` = maksimal 10 koneksi ke Neon (koneksi direct).
- Sesi anggota tetap valid lintas deploy dan instance karena key ring disimpan di database.

Perintah ini mencetak **Service URL** (`https://habit-assic-xxxx.asia-southeast1.run.app`). Daftarkan redirect URI-nya (§4).

## 10. Domain (opsional)

```bash
gcloud beta run domain-mappings create --service habit-assic --domain <domain> --region $REGION
```

Tambahkan record DNS yang ditampilkan Google, tunggu sertifikat HTTPS terbit, lalu daftarkan
`https://<domain>/api/auth/callback/google` di OAuth client (§4). Domain mapping berstatus *preview*; alternatif
berbayar: Load Balancer atau Firebase Hosting di depan Cloud Run.

## 11. Verifikasi

```bash
URL=https://<url-cloud-run-atau-domain>
curl -s $URL/api/health          # {"status":"ok"}         proses hidup
curl -s $URL/api/health/ready    # {"status":"ok"}         database terjangkau (503 bila tidak)
curl -si $URL/api/me | head -12  # 401 + X-Frame-Options: DENY, nosniff, Strict-Transport-Security
```

Lalu checklist manual **M1–M8** di [TESTING.md](TESTING.md) — minimal M1 (login admin dari `ADMIN_EMAILS`), M2
(login akun lain = anggota), M3 (lapor), M6 (nonaktifkan anggota). Ini sekaligus menutup **B1/D3b**.

## 12. Buka aplikasi untuk semua anggota

Selama status app Google masih **Testing**, hanya *test user* yang bisa login. (Bila client yang dipakai Vercel sudah
*In production*, langkah ini sudah beres.)

1. Google Cloud → **Google Auth Platform** → **Audience** → **Publish app**.
2. Scope hanya `openid`, `email`, `profile` → tanpa review Google.
3. **Jangan upload logo** di halaman Branding (memicu verifikasi brand berhari-hari).

Anggota baru otomatis terdaftar sebagai **USER** saat login pertama. Menambah admin: login sebagai admin → **Anggota** →
buka anggota → **Jadikan admin**.

## 13. Pindah dari Vercel + Supabase (sekali saja)

Data production sekarang ada di **Supabase Tokyo**. Skema Neon dibuat oleh Job (§8), lalu **data saja** disalin.
Kerjakan di jam sepi (setelah laporan Subuh, mis. pukul 08.00–10.00 WIB). `pg_dump`/`psql` dijalankan lewat Docker agar
versinya 18 (sama dengan Neon; `pg_dump` 18 bisa membaca Supabase versi lebih lama).

```bash
SUPABASE="postgresql://postgres.<ref>:<password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"   # session pooler 5432
NEON="postgresql://neondb_owner:<password>@ep-xxxx.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"   # direct, bukan -pooler
PG="docker run --rm -i -v $PWD:/work -w /work postgres:18-alpine"
```

1. **Persiapan (boleh hari sebelumnya):** §3–§11 selesai di Cloud Run, login Google sudah diuji dengan data kosong.
   Data uji yang terbentuk akan dihapus di langkah 4.
2. **Hentikan penulisan di aplikasi lama.** Di Vercel: hapus/alihkan deployment production (atau set domain ke halaman
   pemeliharaan) agar tidak ada laporan baru yang masuk ke Supabase setelah disalin.
3. **Backup penuh Supabase** (simpan di tempat aman, bukan di repo):

   ```bash
   $PG pg_dump "$SUPABASE" --schema=public --no-owner --no-privileges --file=habit-supabase-$(date +%F).sql
   ```

4. **Kosongkan tabel data di Neon** (skema & riwayat migrasi tetap; program hasil seed dan data uji ikut terhapus,
   karena id program harus sama dengan Supabase):

   ```bash
   $PG psql "$NEON" -v ON_ERROR_STOP=1 -c 'TRUNCATE logs, activities, accounts, users, programs, data_protection_keys RESTART IDENTITY'
   ```

5. **Salin data saja** dalam satu transaksi:

   ```bash
   $PG pg_dump "$SUPABASE" --data-only --schema=public --exclude-table=_prisma_migrations \
     --no-owner --no-privileges --file=habit-data.sql
   $PG psql "$NEON" -v ON_ERROR_STOP=1 --single-transaction --file=habit-data.sql
   ```

6. **Cocokkan jumlah baris** di kedua database (angkanya harus sama):

   ```bash
   Q="select 'users',count(*) from users union all select 'accounts',count(*) from accounts union all
      select 'programs',count(*) from programs union all select 'activities',count(*) from activities union all
      select 'logs',count(*) from logs order by 1"
   $PG psql "$SUPABASE" -Atc "$Q"; $PG psql "$NEON" -Atc "$Q"
   ```

7. **Uji** di Cloud Run dengan akun admin: statistik dan monitoring menampilkan data lama dengan angka yang sama
   seperti di aplikasi lama (M4, M5). Lalu umumkan link baru. Semua anggota **login ulang sekali** (B3).
8. **Setelah stabil 1–2 minggu:** hapus project Vercel, hapus redirect URI Vercel di Google, hapus `.env.production.local`.
   Project Supabase dipertahankan sebentar sebagai cadangan, lalu dihapus. Hapus juga file dump lokal.

Rollback cutover (bila ada masalah besar sebelum langkah 8): aktifkan kembali deployment Vercel; data di Supabase
masih utuh, tapi laporan yang masuk ke Neon sejak cutover harus disalin balik atau diisi ulang.

## 14. Operasional: rilis, rollback, backup

### Rilis perubahan

```bash
git push                                   # pre-push hook: npm run verify
TAG=$(git rev-parse --short HEAD)
gcloud builds submit --tag $IMAGE:$TAG .
gcloud run jobs update habit-migrate --image $IMAGE:$TAG --region $REGION
gcloud run jobs execute habit-migrate --region $REGION --wait
gcloud run deploy habit-assic --image $IMAGE:$TAG --region $REGION
```

Sebaiknya tidak rilis antara pukul 04.00–07.00 WIB (jam lapor Subuh).

### Mengubah struktur database

1. Ubah `database/schema.prisma`.
2. Lokal (DB dev): `npm run db:migrate -- --name deskripsi_perubahan` → folder baru di `database/migrations/`.
3. Sesuaikan `backend/src/HabitAssic.Api/Domain/Entities.cs` & `Data/AppDbContext.cs`, lalu
   `HABIT_DB_TESTS=1 dotnet test backend/HabitAssic.slnx` dan `npm run test:e2e`.
4. Commit **termasuk folder migrasi**. File `.sql` migrasi dikunci ke LF (`.gitattributes`): checksum-nya dicatat di database.

> Migrasi hanya maju. Untuk membatalkan, buat migrasi baru yang membalik perubahan.

### Rollback aplikasi

```bash
gcloud run revisions list --service habit-assic --region $REGION
gcloud run services update-traffic habit-assic --region $REGION --to-revisions <revisi-sebelumnya>=100
```

Database **tidak** ikut mundur; aman selama kode lama cocok dengan skema terbaru. Bila tidak, restore dari riwayat Neon.

### Backup

- Admin bisa **Export CSV** kapan saja.
- Neon: *point-in-time restore* (lama riwayat sesuai paket).
- Backup penuh manual (mis. bulanan, dan sebelum migrasi yang mengubah data):
  `$PG pg_dump "$NEON" --schema=public --no-owner --file=habit-backup-$(date +%F).sql`

### Rotasi secret

```bash
printf '%s' '<nilai baru>' | gcloud secrets versions add habit-db --data-file=-
gcloud run deploy habit-assic --image $IMAGE:$TAG --region $REGION   # revisi baru membaca :latest
```

Mengosongkan tabel `data_protection_keys` membuat semua anggota ter-logout (data aman) — hanya bila key ring bocor.

## 15. Pemantauan

- **Log:** Cloud Run → habit-assic → *Logs*.
- **Health:** `/api/health` (proses) dan `/api/health/ready` (database). Pasang *uptime check* (Cloud Monitoring) ke
  `/api/health/ready`; ingat Neon Free tidur saat idle, jadi uptime check yang sering juga membuatnya terus bangun
  (memakai jam compute) — interval 15–30 menit sudah cukup, atau tanpa uptime check.
- **Biaya:** budget alert (§1); jam compute di dashboard Neon.
- **Image lama:** simpan beberapa tag terakhir, hapus sisanya agar Artifact Registry tetap di kuota gratis:

  ```bash
  gcloud artifacts docker images list $IMAGE --include-tags --sort-by=~UPDATE_TIME
  gcloud artifacts docker images delete $IMAGE:<tag-lama> --delete-tags --quiet
  ```

## 16. Menjalankan stack production secara lokal

```bash
docker compose up --build        # PostgreSQL → migrate (sekali jalan) → app di http://localhost:8080
docker compose down              # berhenti (data tetap di volume pgdata); tambah -v untuk menghapus data
```

Sama dengan Cloud Run: image yang sama, Job `migrate` sebelum app, key ring di PostgreSQL. `DATABASE_URL` di `.env`
**tidak** dipakai compose. Login Google sungguhan: isi `AUTH_GOOGLE_*` di `.env` dan daftarkan
`http://localhost:8080/api/auth/callback/google` di OAuth client.

Tanpa Docker, perintah migrasi yang sama bisa dijalankan dari checkout (membaca `DATABASE_URL_UNPOOLED`/`DIRECT_URL`/`DATABASE_URL`
dari `.env`): `npm run db:migrate:app`.

## 17. Troubleshooting

| Gejala | Penyebab | Solusi |
|---|---|---|
| `Error 400: redirect_uri_mismatch` | URL belum/salah didaftarkan | §4, persis `https://<host>/api/auth/callback/google` |
| Redirect URI Google berisi `http://` | Proxy tidak mengirim `X-Forwarded-Proto` | Cloud Run mengirimnya; periksa bila ada proxy lain di depan |
| "Access blocked: app has not completed verification" | App masih *Testing* | §12 Publish app |
| Login kembali ke `/login?error=Configuration` | DB tidak terjangkau atau `AUTH_GOOGLE_*` salah | Log revisi; `/api/health/ready` |
| Revisi gagal start, log berisi "Konfigurasi tidak valid" | Variabel wajib kosong | Isi sesuai §6 |
| Job migrate: "failed earlier and was not rolled back" | Migrasi pernah gagal di luar Job ini (mis. Prisma) | Perbaiki DB, lalu `npx prisma migrate resolve --rolled-back <nama>` |
| Job migrate: "Migration failed, rolled back: …" | SQL migrasi error | Tidak ada yang berubah; perbaiki migrasi, rilis ulang |
| Semua orang ter-logout setiap deploy | `DATA_PROTECTION_KEYS_PATH` ter-set ke folder di container | Hapus variabel itu (key ring kembali ke database) |
| Request pertama pagi hari lambat | Cold start + Neon bangun | Wajar; `--min-instances 1` bila mengganggu (berbayar) |
| `remaining connection slots are reserved` | Pool × instance melebihi batas Neon | Kecilkan `Maximum Pool Size` atau `--max-instances` |
| `prepared statement "s0" already exists` | Migrasi/Prisma CLI lewat koneksi pooled | Migrasi selalu lewat koneksi *direct* (`DATABASE_URL_UNPOOLED`/`DIRECT_URL`, §3) |
| Job migrate: `advisory lock` macet / `relation … does not exist` | Secret memakai host `-pooler` | `habit-db` harus host tanpa `-pooler` |
| SQLSTATE `53000` "exceeded the quota" | Kuota Neon Free (jam compute/transfer) habis | Tunggu periode berikutnya atau upgrade; data tidak hilang |
| Tanggal laporan salah hari | `APP_TIMEZONE` diubah | Kembalikan ke `Asia/Jakarta` |
