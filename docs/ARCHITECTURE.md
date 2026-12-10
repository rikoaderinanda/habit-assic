# Habit Assic — Analysis & Architecture

> Disusun 27 September 2026 (Phase 1). Bagian 3–9 diperbarui setelah migrasi ke **React + ASP.NET Core .NET 10**
> (Oktober–November 2026, lihat [REFACTOR_PLAN.md](REFACTOR_PLAN.md)). Aturan bisnis & skema database tidak berubah.

---

## 1. Analisa Requirement

### 1.1 Aktor

| Aktor | Deskripsi | Cara jadi aktor |
|---|---|---|
| **USER** (Anggota) | Anggota satu grup | Login Google pertama kali → role `USER` tanpa grup, lalu bergabung dengan **kode undangan** grup |
| **ADMIN** | Pengurus satu grup: anggota, program, dan monitoring **grupnya sendiri** | Dipromosikan oleh ADMIN grup itu atau SUPER_USER |
| **SUPER_USER** | Pengelola semua grup: membuat/mengubah/menonaktifkan grup, memindahkan anggota, mengangkat admin & super user | Email di env `ADMIN_EMAILS` (bootstrap), atau dipromosikan SUPER_USER lain |

### 1.2 Functional Requirements

| ID | Requirement | Aktor | Phase |
|---|---|---|---|
| F-01 | Login dengan Google OAuth; user baru otomatis dibuat, role default `USER` | Semua | 4 |
| F-02 | Dashboard user: foto & nama Google, daftar program aktif, tombol "Isi Laporan Subuh Hari Ini" | USER | 5 |
| F-03 | Form laporan: tanggal otomatis hari ini (WIB), pilihan `BERJAMAAH` / `SENDIRI`, catatan opsional | USER | 5 |
| F-04 | Satu laporan per user, per program, per tanggal. Jika sudah ada → "Anda sudah mengisi laporan hari ini" | USER | 5 |
| F-05 | Statistik bulan berjalan: total hari, berjamaah, sendiri, belum isi, persentase; progress circle, chart, kalender | USER | 5 |
| F-06 | Riwayat ibadah pribadi (per bulan) | USER | 5 |
| F-07 | Admin dashboard `/admin/dashboard`: total anggota, sudah input, belum input, berjamaah, sendiri (hari ini) | ADMIN | 6 |
| F-08 | Tabel monitoring anggota: nama, total input, jamaah, sendiri, persentase; search, filter bulan, pagination, sorting | ADMIN | 6 |
| F-09 | Detail anggota: nama + riwayat `Tanggal | Status` | ADMIN | 6 |
| F-10 | Kelola program: tambah, ubah, aktif/nonaktif | ADMIN | 6 |
| F-11 | Export CSV: nama, jumlah jamaah, jumlah sendiri, persentase (sesuai filter bulan) | ADMIN | 6 |
| F-12 | Audit log: `LOGIN`, `SUBMIT_ACTIVITY` (ditambah aksi admin: `EXPORT_CSV`, `PROGRAM_*`, `ROLE_CHANGE`) | Sistem | 4–6 |
| F-13 | Kelola role anggota (promote/demote ADMIN) — pelengkap F-10 agar admin tidak bergantung pada env | ADMIN | 6 |
| F-15 | **Grup**: SUPER_USER membuat grup (otomatis mendapat program bawaan dan kode undangan), mengganti nama, menonaktifkan, membuat kode baru, memasukkan user tanpa grup, dan memindahkan anggota antar grup. ADMIN melihat grupnya sendiri dan kode undangannya. | SUPER_USER, ADMIN | 12 |
| F-16 | **Gabung grup**: user tanpa grup melihat halaman "Gabung ke grup" dan memasukkan kode undangan (`XXXX-XXXX`, tidak peka huruf besar/spasi/tanda hubung). | USER | 12 |
| F-17 | **Saling mengingatkan**: beranda anggota menampilkan "Belum lapor hari ini" per program yang dibuka hari ini — siapa saja di grup yang belum lapor (jumlah sudah lapor/total). | Semua | 12 |
| F-14 | **Tadarus Qur'an**: admin memilih jenis program *Tadarus* dan jadwal hari dalam sepekan (default Senin); anggota mengisi bacaan *dari surah:ayat sampai surah:ayat*. Beranda menampilkan sesi berikutnya dan progres menuju khatam; admin melihat bacaan tiap anggota per sesi. | Semua | 11 |

### 1.3 Non-Functional Requirements

| Kategori | Requirement |
|---|---|
| UX | Mobile-first, bottom navigation di mobile, sidebar di desktop; loading, empty, dan error state; toast |
| Design | Ringan & bersih: permukaan netral, border tipis, aksen hijau seperlunya; light / dark / sistem |
| Security | Otorisasi berbasis role di server (bukan hanya UI), validasi input eksplisit di endpoint, secret di env |
| Integritas data | Unique constraint di level DB (bukan hanya pengecekan di aplikasi) |
| Performa | Query terfilter per bulan/program, pagination di server, index pada kolom query; SPA ringan dengan cache TanStack Query |
| Biaya | Satu container kecil + Supabase Free (500 MB DB, koneksi terbatas → pakai pooler) |
| Extensibility | Skema generik untuk program lain (Tahajud, Puasa, Tilawah, Kajian, Hafalan) |

### 1.4 Business Rules & Keputusan Desain

Aturan berikut tidak disebut eksplisit di brief. Saya tetapkan default di bawah; koreksi sebelum Phase 2 jika tidak sesuai.

| # | Aturan | Alasan |
|---|---|---|
| BR-1 | **Zona waktu `Asia/Jakarta` (WIB)** untuk semua perhitungan "hari ini" dan bulan. Bisa diubah lewat env `APP_TIMEZONE`. | Server/container berjalan di UTC. Tanpa ini, laporan jam 04:30 WIB tercatat sebagai tanggal kemarin. |
| BR-2 | `activities.date` disimpan sebagai `DATE` (tanpa jam), dihitung di server, **tidak pernah diterima dari client**. | Mencegah user mengisi tanggal lampau/masa depan lewat manipulasi request. |
| BR-3 | User **tidak bisa backfill** hari yang terlewat dan **tidak bisa mengubah** laporan yang sudah dikirim. | Sesuai brief ("tanggal otomatis hari ini"; "sudah mengisi" → berhenti). Menjaga kejujuran data. |
| BR-4 | **Persentase = Jamaah ÷ Hari efektif × 100**, dibulatkan. Contoh brief: 25 ÷ 30 = 83%. | Sesuai contoh di brief. |
| BR-5 | **Hari efektif** = hari dari `max(awal bulan, tanggal user bergabung, tanggal mulai program)` sampai `min(akhir bulan, hari ini)`. | Anggota yang baru bergabung tanggal 20 tidak dianggap "belum isi" untuk tanggal 1–19. Hari yang belum tiba tidak dihitung. |
| BR-6 | **Belum isi** = Hari efektif − (Jamaah + Sendiri). **Hari ini hanya dihitung setelah dilaporkan**; sebelum itu statusnya "Hari ini" (belum terlewat). | Konsisten dengan contoh: 30 = 25 + 4 + 1. Hari ini belum berakhir, jadi tidak adil dihitung "belum isi" pukul 03:00 sebelum Subuh. |
| BR-7 | "Total hari" pada kartu statistik = jumlah hari di bulan tersebut; progres dihitung terhadap hari efektif. | Kartu menampilkan konteks bulan; angka persentase tetap adil. |
| BR-12 | **Streak** = jumlah hari JAMAAH berturut-turut sampai hari ini (atau kemarin jika hari ini belum diisi). SENDIRI atau hari kosong memutus streak. | Motivasi istiqamah tanpa menghukum anggota yang belum sempat mengisi pagi ini. |
| BR-8 | Tombol laporan hanya aktif untuk program dengan `active = true`. Program nonaktif tetap tampil di riwayat. | Riwayat tidak boleh hilang saat program ditutup. |
| BR-9 | Admin pertama di-bootstrap via env `ADMIN_EMAILS` (dipisah koma); dicek setiap login. | Menghindari akses manual ke database hanya untuk membuat admin pertama. |
| BR-10 | ADMIN juga bisa mengisi laporan (admin bisa sekaligus anggota asrama). Admin tidak bisa men-demote dirinya sendiri. | Mencegah sistem kehilangan semua admin. |
| BR-13 | **Jadwal mingguan** (`programs.scheduleDays`, ISO 1 = Senin … 7 = Ahad; kosong = setiap hari). Laporan hanya diterima pada hari terjadwal; hari di luar jadwal berstatus `OFF` dan tidak dihitung sebagai hari efektif maupun "belum isi". | Tadarus hanya Senin: anggota tidak boleh dianggap bolos pada hari Selasa–Ahad. |
| BR-14 | **Jenis program** (`SHALAT` / `TADARUS`) tetap setelah dibuat, seperti slug. Program Shalat menerima `JAMAAH`/`SENDIRI` tanpa bacaan; Tadarus menerima `HADIR` + bacaan lengkap. Persentase Tadarus = sesi hadir ÷ sesi terjadwal. BR-2/BR-3 tetap berlaku (tanggal dari server, tanpa backfill/ubah). | Bentuk setiap laporan bergantung pada jenis; mengubahnya akan merusak riwayat. |
| BR-15 | **Bacaan** disimpan sebagai rentang inklusif `surahFrom:ayahFrom → surahTo:ayahTo` (boleh lintas surah). Jumlah ayat, juz, dan progres khatam dihitung dari data statis mushaf (114 surah, 6.236 ayat) di `backend/…/Domain/Rules/Quran.cs` (salinan untuk form: `frontend/src/lib/quran.ts`). Form otomatis melanjutkan dari ayat setelah bacaan terakhir. Progres khatam = posisi akhir bacaan terakhir ÷ 6.236; bacaan yang sampai An-Nas 6 dihitung 1× khatam. | Tanpa tabel master surah: data mushaf tidak pernah berubah. |
| BR-11 | Anggota yang dihitung di monitoring (dashboard, tabel anggota, export, dan "Belum lapor hari ini") = user aktif (`isActive = true`) **di grup itu dengan role `USER`**. ADMIN dan SUPER_USER tetap bisa mengisi laporan dan melihat statistiknya sendiri, tetapi tidak dimonitor. Admin dapat menonaktifkan anggota yang sudah keluar asrama. | Anggota alumni tidak boleh merusak persentase "belum input". |
| BR-16 | **Grup.** Setiap user paling banyak di 1 grup (`users.group_id`), setiap program milik 1 grup (`programs.group_id`, slug unik per grup). Anggota hanya melihat program dan teman grupnya. Tanpa grup (atau grupnya nonaktif) → API anggota `403 NO_GROUP` / `GROUP_INACTIVE`; frontend menampilkan halaman gabung grup. | Data dan monitoring tiap grup terpisah; kode undangan menggantikan pendaftaran manual. |
| BR-17 | **Lingkup akses.** ADMIN selalu dibatasi ke grupnya sendiri (anggota di luar grup → 404) dan tidak bisa memberi atau mengubah SUPER_USER. SUPER_USER memilih grup di halaman admin (header `X-Habit-Group`, disimpan di browser; default grupnya sendiri, lalu grup tertua). SUPER_USER aktif terakhir tidak bisa di-demote/dinonaktifkan (`LAST_SUPER_USER`). ADMIN yang dipindah grup kembali menjadi USER. | Admin grup tidak boleh melihat data grup lain; sistem tidak boleh kehilangan semua super user. |
| BR-18 | **Migrasi data lama**: semua user & program yang ada masuk ke grup awal "Asrama"; ADMIN lama menjadi SUPER_USER (migration `groups`). | Tidak ada data yang hilang; pengurus lama tetap punya akses penuh. |

---

## 2. ERD Database

Prinsip: **Program Management System**. `programs` bersifat generik, `activities` mencatat partisipasi apa pun. Subuh hanyalah satu baris di `programs`.

```mermaid
erDiagram
    users ||--o{ accounts : "has (OAuth)"
    users ||--o{ activities : submits
    programs ||--o{ activities : "has"
    users ||--o{ logs : "generates"

    users {
        uuid id PK
        string name
        string email UK
        timestamp emailVerified "warisan Auth.js"
        string image
        enum role "USER | ADMIN, default USER"
        boolean isActive "default true"
        timestamp createdAt
        timestamp updatedAt
    }

    accounts {
        uuid id PK
        uuid userId FK
        string type
        string provider
        string providerAccountId
        string refresh_token
        string access_token
        int expires_at
        string token_type
        string scope
        string id_token
        string session_state
    }

    programs {
        uuid id PK
        string slug UK "subuh-berjamaah"
        string name
        string description
        enum kind "SHALAT | TADARUS, default SHALAT"
        int[] scheduleDays "ISO weekday, [] = setiap hari"
        boolean active "default true"
        date startDate "nullable"
        date endDate "nullable"
        timestamp createdAt
        timestamp updatedAt
    }

    activities {
        uuid id PK
        uuid userId FK
        uuid programId FK
        date date "WIB, server-side"
        enum status "JAMAAH | SENDIRI"
        string notes "nullable, max 500"
        smallint surahFrom "TADARUS, nullable"
        smallint ayahFrom "TADARUS, nullable"
        smallint surahTo "TADARUS, nullable"
        smallint ayahTo "TADARUS, nullable"
        timestamp createdAt
        timestamp updatedAt
    }

    logs {
        uuid id PK
        uuid userId FK "nullable (SET NULL)"
        enum action
        json metadata "nullable"
        string ipAddress "nullable"
        timestamp createdAt
    }
```

### 2.1 Constraint & Index

| Tabel | Constraint / Index | Tujuan |
|---|---|---|
| `users` | `UNIQUE(email)` | Satu akun per email Google |
| `accounts` | `UNIQUE(provider, providerAccountId)`, `INDEX(userId)`, FK `userId → users.id ON DELETE CASCADE` | Tabel warisan skema Auth.js; dipakai backend untuk menautkan akun Google |
| `programs` | `UNIQUE(slug)`, `INDEX(active)` | Lookup stabil di URL (`/report/subuh-berjamaah`) |
| `activities` | **`UNIQUE(userId, programId, date)`** | **Aturan inti: 1 laporan / user / program / hari** — dijaga DB, jadi tahan race condition (double-tap submit) |
| `activities` | `INDEX(programId, date)` | Admin: "siapa yang sudah input hari ini" & agregasi bulanan |
| `activities` | *(dicakup oleh unique di atas)* | Riwayat & statistik user selalu memfilter `userId + programId + rentang date`, yaitu prefix dari unique index. Index `(userId, date)` terpisah jadi redundan dan **tidak dibuat**. |
| `programs` | `CHECK (end_date >= start_date)` | Rentang program valid |
| `programs` | `CHECK (schedule_days <@ {1..7})` | Jadwal hanya berisi hari ISO |
| `activities` | `CHECK` bacaan lengkap (4 kolom terisi semua atau kosong semua) & tidak mundur (`(surah_to, ayah_to) >= (surah_from, ayah_from)`, surah 1–114) | Integritas bacaan Tadarus; batas ayat per surah divalidasi di backend (`Domain/Rules/Quran.cs`) |
| Semua tabel | **Row Level Security aktif, tanpa policy** | Menutup Supabase Data API (PostgREST, role `anon`/`authenticated`). Prisma terhubung sebagai owner tabel sehingga tidak terpengaruh. Migration `security_hardening`. |
| `activities` | FK `userId → users ON DELETE CASCADE`, FK `programId → programs ON DELETE RESTRICT` | Program yang punya data tidak bisa dihapus (harus dinonaktifkan) |
| `logs` | `INDEX(userId, createdAt)`, `INDEX(action, createdAt)`, FK `userId → users ON DELETE SET NULL` | Audit log tetap ada walau user dihapus |

### 2.2 Enum

```text
Role           : USER, ADMIN, SUPER_USER
ProgramKind    : SHALAT, TADARUS
ActivityStatus : JAMAAH, SENDIRI, HADIR
LogAction      : LOGIN, SUBMIT_ACTIVITY, EXPORT_CSV,
                 PROGRAM_CREATE, PROGRAM_UPDATE, ROLE_CHANGE, USER_STATUS_CHANGE
```

Label UI "BERJAMAAH" dipetakan ke nilai enum `JAMAAH`.

### 2.3 Jalur Ekstensi untuk Program Lain

| Program masa depan | Yang dibutuhkan | Perubahan skema |
|---|---|---|
| Tahajud, Kajian | Status ya/tidak | Tambah nilai enum `HADIR` / `TIDAK_HADIR` (1 migration) + `programs.statusOptions` |
| Puasa | Status ya/tidak per hari | Sama seperti di atas |
| Tilawah, Hafalan | Surah & ayat | ✅ Sudah tersedia lewat jenis `TADARUS` (kolom bacaan) |

Tabel, relasi, unique constraint, statistik, dan halaman admin **tidak berubah**. Semua query sudah memfilter berdasarkan `programId`.
Kolom `statusOptions` dan `value` sengaja **belum** dibuat sekarang (YAGNI). Skema saat ini sudah bisa menampungnya tanpa refactor.

---


## 3. Architecture Diagram

### 3.1 System Context

```mermaid
flowchart LR
    U["📱 Anggota / Admin<br/>(Browser mobile/desktop)"]
    G["Google OAuth 2.0"]

    subgraph Host["Container (Docker) · ASP.NET Core .NET 10"]
        SPA["SPA React (wwwroot)<br/>fallback index.html"]
        API["Minimal API /api/*<br/>cookie auth · CSRF header"]
    end

    subgraph Supabase["Supabase (Free)"]
        POOL["Supavisor Pooler :6543<br/>(runtime)"]
        PG[("PostgreSQL")]
    end

    U -- HTTPS --> SPA
    U -- "fetch /api (same origin)" --> API
    API <-- "OAuth code flow" --> G
    API -- "EF Core + Npgsql (DATABASE_URL)" --> POOL --> PG
    DEV["perintah migrate (Cloud Run Job)<br/>atau npm run db:deploy (Prisma CLI)"] -- "DIRECT_URL" --> PG
```

Satu origin: backend menyajikan file statis SPA sekaligus API, sehingga cookie sesi `SameSite=Lax` cukup dan tidak ada CORS.
Saat development, Vite (`:3000`) mem-proxy `/api` ke backend (`:5080`).

### 3.2 Layered Architecture

```mermaid
flowchart TB
    subgraph FE["frontend/src (React)"]
        P["pages/ (beranda, lapor, statistik, riwayat, admin/* lazy)"]
        C["components/ (ui, shell, domain, toast)"]
        Q["lib/queries.ts (TanStack Query) · lib/api.ts (fetch + X-Requested-With)"]
    end

    subgraph BE["backend/src/HabitAssic.Api (.NET)"]
        F["Features/* (endpoint: Auth, Member, Admin, Shared queries)"]
        I["Infrastructure/ (CurrentUser, AuditLogger, ApiError, HttpPipeline, AppSettings)"]
        R["Domain/Rules (tanggal WIB, jendela program, statistik, streak, mushaf, monitoring)"]
        D["Data/AppDbContext (EF Core → skema existing)"]
    end

    P --> Q --> F
    P --> C
    F --> I
    F --> R
    F --> D
```

Aturan:
- **Logika bisnis hanya di backend** (`Domain/Rules`). Frontend merender DTO, sehingga angka admin & anggota selalu identik.
  Data mushaf disalin ke frontend hanya untuk form (daftar surah, hitung ayat langsung).
- `Domain/Rules` murni (tanpa DB/HTTP) dan diuji unit di `backend/tests`.
- Skema database didefinisikan oleh migrasi SQL di `database/migrations` (lihat §5). `AppDbContext` memetakan tabel/kolom
  snake_case, enum PostgreSQL, `int[]`, dan `jsonb` yang sudah ada — tidak memakai EF migrations.

### 3.3 Alur Autentikasi & Otorisasi

```mermaid
sequenceDiagram
    actor U as User
    participant S as SPA
    participant A as API (ASP.NET Core)
    participant G as Google
    participant DB as PostgreSQL

    U->>S: Buka /dashboard
    S->>A: GET /api/me
    A-->>S: 401 → SPA arahkan ke /login
    U->>A: GET /api/auth/login?returnUrl=…
    A->>G: Redirect OAuth (state + PKCE)
    G-->>A: /api/auth/callback/google + code
    A->>A: SignInFlow: email_verified? akun nonaktif?
    A->>DB: Buat/tautkan user & account (role USER) · ADMIN_EMAILS → ADMIN (+ log ROLE_CHANGE)
    A->>DB: Update nama/foto · INSERT logs (LOGIN)
    A-->>U: Cookie "habit.session" (DataProtection, berisi user id saja; httpOnly, Secure, SameSite=Lax, 30 hari sliding)
    S->>A: GET /api/admin/dashboard
    A->>DB: CurrentUser: baca role & isActive (sekali per request)
    alt bukan ADMIN
        A-->>S: 403 FORBIDDEN
    else ADMIN
        A-->>S: 200 JSON
    end
```

Keputusan penting:
- **Cookie hanya berisi user id; role tidak disimpan.** Setiap request membaca role & `isActive` dari DB, sehingga promosi,
  pencabutan role, dan penonaktifan akun langsung berlaku tanpa login ulang. Akun nonaktif → `401 SESSION_INVALID`.
- Token OAuth Google (access/refresh/id) **tidak disimpan**. Aplikasi hanya butuh identitas.
- `returnUrl` disanitasi (`Common/SafeRedirect.cs`) agar tidak bisa dipakai untuk open redirect.
- Redirect URI Google tetap `<origin>/api/auth/callback/google` (sama dengan aplikasi Next.js sebelumnya).
- Key ring DataProtection disimpan di tabel `data_protection_keys` (`PersistKeysToDbContext`), sehingga sesi tetap valid
  lintas restart, deploy, dan instance tanpa disk persisten. `DATA_PROTECTION_KEYS_PATH` (opsional) memakai folder sebagai gantinya.

### 3.4 Alur Submit Laporan

```mermaid
sequenceDiagram
    actor U as User
    participant F as Form laporan (React)
    participant A as POST /api/activities
    participant DB as PostgreSQL

    U->>F: Pilih Berjamaah, Kirim
    F->>A: { programId, status, notes, reading? } + X-Requested-With: fetch
    A->>A: CurrentUser · validasi field · date = hari ini (APP_TIMEZONE)
    A->>DB: Cek program aktif, jendela tanggal & jadwal
    A->>DB: INSERT activities
    alt Unique violation (23505)
        A-->>F: ALREADY_SUBMITTED
        F-->>U: Toast "Anda sudah mengisi laporan hari ini"
    else Sukses
        A->>DB: INSERT logs (SUBMIT_ACTIVITY)
        A-->>F: 200
        F->>F: invalidate query cache (beranda, statistik)
        F-->>U: Toast sukses + tampilan "sudah mengisi"
    end
```

---

## 4. Route Map

### 4.1 Halaman (React Router)

| Route | Akses | Isi |
|---|---|---|
| `/` | — | Redirect ke `/dashboard` |
| `/login` | Publik | Tombol "Login dengan Google" + pesan error login |
| `/dashboard` | Semua (dengan grup) | Sapaan, daftar "Hari ini" (satu baris per program + tombol Lapor), "Belum lapor hari ini" di grup (ringkas, bisa dibuka), ringkasan bulan |
| `/dashboard/report` · `/dashboard/report/:slug` | USER, ADMIN | Pilih program · form laporan hari ini (Shalat: status; Tadarus: surah & ayat). Di luar jadwal: info sesi berikutnya |
| `/dashboard/stats` | USER, ADMIN | Progress ring, chart, kalender bulanan; filter periode (satu bulan atau rentang ≤ 12 bulan → ringkasan dijumlahkan + grafik per bulan) |
| `/dashboard/history` | USER, ADMIN | Riwayat per bulan, atau rentang ≤ 12 bulan dikelompokkan per bulan |
| `/admin/dashboard` | ADMIN, SUPER_USER | Filter periode (1 bulan, atau rentang sampai 12 bulan: preset 3/6 bulan atau pilih bulan awal–akhir) + program. Bulan berjalan: kartu "Hari ini" (ring sudah lapor, berjamaah/sendiri/belum, daftar belum lapor yang bisa dibuka) atau sesi Tadarus terakhir. Setiap periode: ringkasan (rata-rata %, laporan masuk, belum isi; rentang = jumlah per anggota lalu persentase dihitung ulang), partisipasi harian (1 bulan) atau per bulan (rentang), kartu Anggota dengan tombol tukar "Perlu perhatian" / "Paling konsisten" |
| `/admin/members` | ADMIN | Tabel monitoring (search, filter periode (bulan atau rentang ≤ 12 bulan)/status, sort, pagination) |
| `/admin/members/:id` | ADMIN | Detail anggota + riwayat + ubah role/status |
| `/admin/programs` | ADMIN | Tambah/ubah/aktif-nonaktif program (grup yang dikelola) |
| `/admin/groups` | ADMIN, SUPER_USER | ADMIN: grupnya + kode undangan. SUPER_USER: semua grup, buat/ubah/nonaktifkan, user tanpa grup |

Semua halaman `/admin` terbuka untuk ADMIN dan SUPER_USER; SUPER_USER mendapat **pemilih grup** di atas menu admin.
User tanpa grup aktif (selain SUPER_USER) hanya melihat halaman **Gabung ke grup** setelah login.

Halaman admin di-*lazy load* (chunk terpisah). State tabel (search, bulan, halaman, sort, program) disimpan di
**URL search params** agar bisa di-bookmark dan tetap ada saat refresh.

Navigasi: bottom nav di mobile (**Beranda · Lapor · Statistik · Riwayat** + **Admin**), sidebar mulai `md`
(+ **Habit Saya**; di mobile lewat tombol kelola di bagian Habit pribadi di Beranda).

### 4.2 API

| Method | Path | Akses |
|---|---|---|
| GET | `/api/health` | Publik |
| GET | `/api/auth/login?returnUrl=` · `/api/auth/callback/google` | Publik |
| POST | `/api/auth/logout` | Login |
| GET | `/api/me` (termasuk `group`) | Login |
| GET | `/api/home` (termasuk `reminders`) · `/api/programs/active` · `/api/report/{slug}` | Login + grup |
| GET | `/api/me/overview?program=&month=` · `?program=&from=&to=` (program grup aktif + habit pribadi) | Login |
| GET · POST | `/api/me/habits` (habit pribadi: hari ini, kemarin, streak, bulan ini) | Login |
| PUT · PATCH · DELETE | `/api/me/habits/{id}` · `/api/me/habits/{id}/active` `{ active }` · DELETE hanya tanpa riwayat | Login (pemilik) |
| PUT · DELETE | `/api/me/habits/{id}/days/{yyyy-MM-dd}` (centang / batal; hanya hari ini & kemarin) | Login (pemilik) |
| POST | `/api/activities` | Login + grup |
| POST | `/api/me/join` `{ code }` | Login (tanpa grup) |
| GET | `/api/admin/groups` · POST `/api/admin/groups/{id}/invite-code` | Admin (grupnya) / Super user |
| POST · PUT · PATCH | `/api/admin/groups` · `/api/admin/groups/{id}` · `/api/admin/groups/{id}/active` | Super user |
| GET · PATCH | `/api/admin/groups/unassigned` · `/api/admin/members/{id}/group` `{ groupId }` | Super user |
| GET | `/api/admin/dashboard?program=&month=` · `?program=&from=&to=` | Admin |
| GET | `/api/admin/members?program=&month=&q=&sort=&dir=&page=&status=` (atau `from=&to=`: angka per anggota dijumlahkan) · `/api/admin/members/{id}?program=&month=` | Admin |
| PATCH | `/api/admin/members/{id}/role` · `/api/admin/members/{id}/active` | Admin |
| GET · POST | `/api/admin/programs` | Admin |
| PUT · PATCH | `/api/admin/programs/{id}` · `/api/admin/programs/{id}/active` | Admin |
| GET | `/api/admin/export?…` (CSV, ikut `month` atau `from`/`to`) | Admin |

Error selalu berbentuk `{ code, message, fieldErrors? }` dengan pesan bahasa Indonesia
(mis. `ALREADY_SUBMITTED`, `PROGRAM_CLOSED`, `VALIDATION`, `SELF_CHANGE`, `LAST_SUPER_USER`, `NO_GROUP`, `ALREADY_IN_GROUP`, `CSRF`,
`HABIT_LIMIT`, `HAS_HISTORY`, `DAY_CLOSED`).

**Habit pribadi** memakai tabel `programs` yang sama: `owner_user_id` terisi dan `group_id` kosong (CHECK: tepat satu),
`kind = HABIT`, laporan `HADIR` = selesai. Privat: semua query grup/monitoring/CSV menyaring `group_id`, endpoint admin
menolak program tanpa grup, dan `/api/me/habits` hanya melayani pemiliknya (milik orang lain = 404). Maksimal 10 habit aktif;
slug berawalan `habit-` (dilarang untuk program grup) agar tidak bentrok di pemilih program. Tanpa grup, anggota tetap bisa
memakai habit pribadi (Beranda menampilkan kartu gabung grup).
Endpoint admin memakai grup dari `GroupScope` (ADMIN: grupnya; SUPER_USER: header `X-Habit-Group`) dan
menyertakan `group` di respons. `GET /api/admin/programs` menjawab `{ group, programs }`.

### 4.3 Catatan Implementasi Admin

| Topik | Keputusan |
|---|---|
| Perhitungan monitoring | Satu query anggota + satu query aktivitas bulan itu, dihitung di `Domain/Rules` dengan fungsi statistik yang **sama** dengan halaman anggota. Nyaman untuk ribuan anggota. |
| Anggota yang dihitung | User aktif (`isActive`) dengan role USER di grup yang dikelola (BR-11), mulai dari tanggal bergabung. 20 baris per halaman. |
| Ubah role / status | Tidak bisa mengubah akun sendiri (`SELF_CHANGE`). ADMIN hanya mengatur USER/ADMIN di grupnya (`SUPER_USER_ONLY` untuk selebihnya); jadi ADMIN butuh grup (`NO_GROUP`). SUPER_USER aktif terakhir dilindungi (`LAST_SUPER_USER`). Tercatat sebagai `ROLE_CHANGE` / `USER_STATUS_CHANGE`. |
| Grup | Kode undangan `XXXX-XXXX` dari 31 karakter tanpa yang mirip (0/O, 1/I/L), dibuat dengan RNG kriptografis; unik (`groups_invite_code_key`). Grup baru mendapat program bawaan dari `Features/Groups/DefaultPrograms.cs` (sama dengan `database/seed.sql`). Tercatat `GROUP_CREATE`, `GROUP_UPDATE`, `GROUP_JOIN`, `GROUP_MEMBER_CHANGE`. |
| Program | Slug & jenis tidak dapat diubah setelah dibuat. Program yang punya laporan tidak dihapus (FK `RESTRICT`), hanya dinonaktifkan. |
| Export CSV | Mengikuti filter tabel. UTF-8 dengan BOM, RFC 4180, sel diawali `= + - @` di-escape (anti formula injection). Tercatat `EXPORT_CSV`. |

### 4.4 Standar UI & Aksesibilitas

| Area | Standar |
|---|---|
| Kontras | Teks ≥ 4,5:1 (WCAG 2.1 AA) di tema Modern (default), Terang, dan Gelap. Pilihan tema per perangkat (localStorage): Modern · Sistem · Terang · Gelap. |
| Responsif | Tanpa scroll horizontal di 360 / 768 / 1280px. Tabel monitoring ringkas di layar kecil. |
| Sentuh | Target sentuh ≥ 40–44px di mobile. |
| Keyboard & pembaca layar | Link "Lewati ke konten", `aria-current` di navigasi, status selalu ikon + teks, chart punya alternatif teks. |
| Gerak | `prefers-reduced-motion` dihormati. |
| State | Skeleton, empty state, error state dengan tombol coba lagi, 404 bermerek, toast. |
| Instal ke HP | `manifest.webmanifest`, ikon SVG + maskable, `theme-color`. |
| Privasi | `robots.txt` `Disallow: /` + header `X-Robots-Tag: noindex, nofollow`. |

---

## 5. Folder Structure

```text
asramamonitoring/
├─ backend/
│  ├─ HabitAssic.slnx · Directory.Build.props
│  ├─ src/HabitAssic.Api/
│  │  ├─ Program.cs                 # DI, pipeline, static SPA + fallback
│  │  ├─ Common/                    # Csv, SafeRedirect
│  │  ├─ Data/AppDbContext.cs       # pemetaan EF Core ke skema existing
│  │  ├─ Domain/Entities.cs
│  │  ├─ Domain/Rules/              # Dates, ProgramWindow, MonthlyStats, Monitoring, Quran, TadarusProgress
│  │  ├─ Features/Auth|Member|Admin|Shared/
│  │  ├─ Infrastructure/            # AppSettings, CurrentUser, AuditLogger, ApiError, HttpPipeline
│  │  └─ wwwroot/                   # hasil build SPA (tidak di-commit)
│  └─ tests/HabitAssic.Tests/       # xUnit
├─ frontend/
│  ├─ index.html · vite.config.ts
│  ├─ public/                       # ikon, manifest, robots.txt
│  └─ src/
│     ├─ main.tsx                   # router
│     ├─ pages/ · pages/admin/
│     ├─ components/                # ui, shell, domain, toast
│     └─ lib/                       # api, queries, types, date, labels, quran, theme
├─ database/
│  ├─ schema.prisma                 # definisi skema (dipakai Prisma CLI sebagai alat migrasi)
│  ├─ migrations/                   # SQL migrasi berurutan (riwayat di tabel _prisma_migrations)
│  └─ seed.sql                      # program master, idempoten
├─ docs/
├─ scripts/install-hooks.mjs · .githooks/pre-push
├─ Dockerfile · .dockerignore
├─ .env.example
└─ package.json                     # skrip orkestrasi
```

**Mengapa Prisma CLI masih ada?** Database yang sudah berjalan punya riwayat migrasi Prisma (`_prisma_migrations`).
Prisma dipakai **hanya** sebagai alat migrasi SQL (tanpa Prisma Client, tanpa kode TypeScript), sehingga riwayat itu tetap
berlaku tanpa baseline ulang. Setiap perubahan skema: ubah `database/schema.prisma` → `npm run db:migrate -- --name …` →
sesuaikan `Domain/Entities.cs` + `Data/AppDbContext.cs`.

---

## 6. Dependency List

### 6.1 Backend (.NET 10)

| Package | Fungsi |
|---|---|
| `Microsoft.AspNetCore.Authentication.Google` | Login Google (OAuth) + cookie auth bawaan ASP.NET Core |
| `Npgsql.EntityFrameworkCore.PostgreSQL` | EF Core 10 + driver PostgreSQL (enum, array, jsonb) |
| `xunit`, `Microsoft.NET.Test.Sdk` | Unit test |

Tanggal/zona waktu memakai `TimeZoneInfo` bawaan (ICU aktif: `InvariantGlobalization=false`).

### 6.2 Frontend

| Package | Fungsi |
|---|---|
| `react`, `react-dom` 19 | UI |
| `react-router` 7 | Routing SPA |
| `@tanstack/react-query` 5 | Fetch + cache data |
| `lucide-react` | Ikon |
| `@fontsource-variable/plus-jakarta-sans` | Font (self-hosted) |
| `vite`, `@vitejs/plugin-react`, `tailwindcss` 4 + `@tailwindcss/vite` | Build & styling |
| `typescript`, `vitest`, `prettier` | Typecheck, test, format |

Tanpa Radix/shadcn/Recharts: elemen native (`<select>`, `<dialog>`) dan chart CSS/SVG. JS awal ± 117 kB gzip.

### 6.3 Root

| Package | Fungsi |
|---|---|
| `prisma` 6 (CLI saja) | `migrate dev/deploy/status`, `db execute` (seed) |

### 6.4 Environment Variables

| Variable | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ✅ | Target production: Neon koneksi *pooled* (host `-pooler`; SSL wajib & aturan PgBouncer diterapkan otomatis). Supabase pooler 6543 (`?pgbouncer=true&connection_limit=5`) juga didukung. Format URL `postgresql://…` dikonversi otomatis; connection string Npgsql juga diterima. |
| `DATABASE_URL_UNPOOLED` | Migrasi | Koneksi *direct* Neon (nama dari `neon env pull`). Perintah `migrate` memakainya lebih dulu. |
| `DIRECT_URL` | Migrasi | Koneksi non-pooler untuk Prisma CLI; dipakai `migrate` bila `DATABASE_URL_UNPOOLED` kosong, lalu `DATABASE_URL`. |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | ✅ | OAuth client Google (alias `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) |
| `ADMIN_EMAILS` | ✅ | Daftar email admin awal, dipisah koma |
| `APP_TIMEZONE` | ⛔ | Default `Asia/Jakarta` |
| `DATA_PROTECTION_KEYS_PATH` | ⛔ | Folder key ring cookie. Kosong (default) = key ring di tabel `data_protection_keys`. |

Backend gagal start dengan pesan jelas bila variabel wajib kosong (`Infrastructure/AppSettings.cs`).
Saat Development, backend membaca `.env` di root repo.

---

## 7. Security Design

| Ancaman | Mitigasi |
|---|---|
| Akses tanpa login | Semua endpoint `/api` (kecuali auth & health) mewajibkan sesi → `401`; SPA mengarahkan ke `/login` |
| USER mengakses admin | Setiap endpoint `/api/admin/*` memeriksa role dari DB → `403`; guard route `/admin` di SPA hanya untuk UX |
| Role dicabut tapi cookie masih valid | Role tidak ada di cookie; dibaca dari DB setiap request |
| Manipulasi tanggal / status | Tanggal dihitung server; status divalidasi terhadap jenis program; `userId` dari sesi, **tidak pernah** dari body |
| Double submit / race | `UNIQUE(userId, programId, date)` → `23505` → `ALREADY_SUBMITTED` |
| SQL injection | Hanya query EF Core/LINQ terparameter |
| CSRF | Request non-GET ke `/api` wajib header `X-Requested-With: fetch` (tidak bisa dikirim lintas origin tanpa preflight) + cookie `SameSite=Lax`; OAuth memakai state + PKCE |
| Session theft | Cookie `httpOnly`, `Secure` (production), `SameSite=Lax`, terenkripsi DataProtection |
| CSV injection | Sel diawali `= + - @` di-escape |
| Kebocoran secret | `.env*` di `.gitignore`; frontend tidak menerima secret apa pun |
| Header keamanan | `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS (production), `Cache-Control: no-store` untuk `/api` |
| Kebocoran detail error | Exception hanya di log server; client menerima pesan generik `UNKNOWN` |

---

## 8. Strategi Testing

| Level | Tools | Cakupan |
|---|---|---|
| Unit backend | xUnit | Tanggal WIB, jendela & jadwal program, statistik bulanan, streak, mushaf/khatam, monitoring, CSV, redirect aman |
| Pemetaan DB | xUnit (opt-in `HABIT_DB_TESTS=1`) | Model EF Core cocok dengan skema hasil migrasi |
| Unit frontend | Vitest | Helper tanggal, label, mushaf (form), query string |
| End-to-end | Playwright + axe-core (`e2e/`), API nyata + PostgreSQL lokal, cookie sesi hasil minting | Auth/OAuth redirect, lapor → DB, statistik = API = DB, otorisasi, monitoring, export, role/nonaktif, program, WCAG AA |

Detail & hasil: [TESTING.md](TESTING.md).

---

## 9. Prasyarat dari Pemilik Project

1. **Supabase project** (disarankan `habit-assic-dev` & `habit-assic-prod`). Siapkan connection string *Transaction pooler* dan *Session*.
2. **Google Cloud OAuth Client** (Web application) dengan redirect URI:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<domain-production>/api/auth/callback/google`
3. **Email admin awal** untuk `ADMIN_EMAILS`.
4. **Hosting container** dengan volume persisten (lihat [DEPLOYMENT.md](DEPLOYMENT.md)).
