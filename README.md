# Sugar Check! — Rev19 (Pemisahan Ketat Autentikasi Lokal Dua Arah & Database SQL Supabase)

Seluruh desain UI/UX, tata letak, navigasi mobile/desktop, logo kubus gula, palet warna, Gulu AI, katalog produk, scanner, dan game *Pixel Life: Sugar Impact* dari **Rev17 dipertahankan 100% tanpa perubahan tampilan**. Revisi ini berfokus penuh pada perbaikan penyimpanan database dan penutupan celah kebocoran data.

## Perubahan Utama di Rev19

1. **Pemisahan Ketat Dua Arah Berdasarkan Provider Akun (`google` vs `local/manual`) pada Mode Lokal:**
   - **Akun Google di Form Utama (Login / Sign Up):** Jika email/username akun Google dicoba login manual (email + password) atau daftar ulang di tab *Sign Up*, sistem menolak dengan pesan error yang jelas agar masuk lewat tombol *Sign in with Google* (tanpa auto-bypass). Validasi bentrok juga berjalan langsung di Langkah 1 pendaftaran.
   - **Akun Manual di Tombol Google Lokal:** Jika email akun manual (ber-password) dicoba masuk lewat pop-up *Sign in with Google* mode lokal, sistem menolak dan mengarahkan login lewat form email & password—tanpa membuat akun duplikat maupun menimpa data/password akun lama.
   - **Anti-Collision Handle & Proteksi Edit Profil:** Akun Google baru otomatis mendapat handle unik jika prefix emailnya bentrok dengan username akun manual yang sudah ada (`generateUniqueGoogleHandle`), dan perubahan email/username di menu Profil juga memblokir bentrok lintas akun.

## Perubahan Sebelumnya di Rev18

1. **Migrasi Google Sheets / Excel ke SQL (Supabase PostgreSQL):**
   - Menghapus `sheet-connector.js` dan folder `sheet-sync/` (`SugarCheck_Terkoneksi_Fitur.xlsx`, `sync_excel_sheets.py`).
   - Menambahkan skema SQL siap pakai di `database/schema.sql` untuk 3 fitur utama:
     - **Login & Profil:** `auth.users` + `public.profiles`
     - **Catatan Gula — Hari Ini & Riwayat:** `public.sugar_logs` (termasuk sinkronisasi tambah, hapus 1 item, dan reset harian)
     - **Tracker Aktivitas & Kalori:** `public.activity_logs` (UPSERT harian unik per `user_id` & `log_date`)
   - Menambahkan adapter `supabase-db.js` dan konfigurasi `supabase-config.js` yang kompatibel dengan **GitHub Pages** maupun **Vercel**.
2. **Penutupan Celah Kebocoran Data:**
   - **Row Level Security (RLS):** Aktif di seluruh tabel SQL (`auth.uid() = id / user_id`) sehingga tiap pengguna hanya bisa mengakses datanya sendiri.
   - **Tanpa Password Plain-Text:** Mode Cloud memakai Supabase Auth; mode fallback lokal (jika Supabase belum diisi) kini meng-hash password dengan **salted SHA-256** (`sc_sha256$<salt>$<hash>`) dan otomatis memigrasikan akun lama.
   - **Pembersihan Total Saat Logout / Tamu:** `handleLogout()` dan `continueAsGuest()` kini mereset seluruh state pengguna, riwayat gula, profil, arsip chat, serta menghapus `STORAGE_KEY` agar data akun sebelumnya tidak bocor ke pengguna berikutnya.
   - **Proteksi Akun & Rahasia:** Mencegah pengambilalihan akun password lewat form Google lokal, menghentikan penyimpanan `clientSecret` Fitbit di `localStorage`, menghapus endpoint `/api/sheets-sync` tanpa autentikasi, serta memblokir akses HTTP ke `.env`, `.git`, `server.js`, dan folder sensitif di `server.js`.
   - **Keamanan GitHub:** Menambahkan `.gitignore` dan `.env.example` agar file rahasia tidak ikut terunggah ke repository publik.

## Cara Setup Supabase SQL + Deploy ke GitHub Pages

1. Buat proyek gratis di [Supabase](https://supabase.com).
2. Buka **SQL Editor -> New Query**, salin seluruh isi file `database/schema.sql`, lalu klik **Run**.
3. (Opsional untuk demo cepat tanpa konfirmasi email) Di **Authentication -> Providers -> Email**, matikan *Confirm email* bila ingin pengguna bisa langsung login setelah mendaftar.
4. (Opsional untuk tombol Sign In Google) Aktifkan provider **Google** di **Authentication -> Providers -> Google**, lalu daftarkan URL GitHub Pages kamu di **Authentication -> URL Configuration -> Redirect URLs**.
5. Buka **Project Settings -> API**, salin **Project URL** dan **anon public key**, lalu tempelkan ke file `supabase-config.js`.
6. Push isi folder proyek ini ke repository GitHub, lalu aktifkan **Settings -> Pages -> Deploy from a branch (`main` / root)**.

> **Catatan Mode Fallback:** Jika `supabase-config.js` masih kosong (belum diisi URL & anon key), aplikasi tetap berjalan normal memakai penyimpanan lokal browser terenkripsi (salted SHA-256) tanpa error.
