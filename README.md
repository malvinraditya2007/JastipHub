# JastipHub

JastipHub membantu pengguna mencari perjalanan jastip, melihat toko yang akan dikunjungi, dan menghubungi jastiper lewat WhatsApp. Pengguna juga bisa membuat trip sendiri, menyimpan trip favorit, serta memberi ulasan dengan foto.

Semua perintah di panduan ini dijalankan dari folder utama proyek, yaitu folder yang berisi `package.json`.

## Persiapan pertama kali

1. Pasang Node.js versi 24 atau lebih baru.
2. Buat database bernama `jastiphub` di TiDB Cloud. Nama ini harus sama dengan `DB_NAME` di `.env`.
3. Jika belum ada `.env`, salin [jastiphub-backend/.env.example](jastiphub-backend/.env.example) menjadi `jastiphub-backend/.env` dan [jastiphub-frontend/.env.example](jastiphub-frontend/.env.example) menjadi `jastiphub-frontend/.env`.
4. Isi pengaturan backend berikut di `jastiphub-backend/.env`:

```dotenv
DB_HOST=
DB_USER=
DB_PASSWORD=
DB_NAME=jastiphub

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

HOST=127.0.0.1
PORT=3001
APP_ORIGIN=http://127.0.0.1:5173
COOKIE_SAME_SITE=lax
```

Nilai `DB_...` diambil dari detail koneksi TiDB Cloud. Koneksi dan struktur database tetap sama. Nilai `CLOUDINARY_...` diambil dari akun Cloudinary. Isi ketiga pengaturan Cloudinary agar foto profil, cover trip, dan foto ulasan disimpan di sana.

5. Isi alamat API di `jastiphub-frontend/.env`:

```dotenv
VITE_API_BASE_URL=http://127.0.0.1:3001/api/v1
```

Konfigurasi frontend hanya memakai variabel dengan awalan `VITE_`. Nilai ini masuk ke JavaScript yang dibaca browser, jadi jangan menaruh password database atau secret Cloudinary di sana. Alamat di atas juga menjadi nilai bawaan jika variabel belum diisi.

File `.env` berisi informasi pribadi untuk mengakses layanan tersebut. File ini sudah diabaikan Git; `.env.example` hanya berisi contoh isian kosong.

Setelah itu, buka terminal di folder utama proyek dan jalankan:

```powershell
npm ci
npm run dev
```

`npm ci` memasang paket yang diperlukan proyek. Setelah pemasangan dan pengaturan awal selesai, untuk menjalankan aplikasi lagi cukup gunakan `npm run dev`.

Saat aplikasi mulai berjalan, tabel database disiapkan otomatis melalui migration di `jastiphub-backend/src/database/migrations/`. Jadi, untuk langkah di atas kamu tidak perlu menjalankan `npm run db:init` terpisah. Perintah itu disediakan jika ingin menyiapkan tabel tanpa menyalakan aplikasi.

Buka **<http://127.0.0.1:5173>**. `npm run dev` menjalankan dua proses dan menghentikan keduanya ketika salah satunya berhenti:

- Frontend: Vite di **<http://127.0.0.1:5173>**.
- Backend: Express di **<http://127.0.0.1:3001>**, dengan API di `/api/v1` dan foto lokal di `/uploads`.

Untuk menjalankan secara terpisah, gunakan dua terminal dari folder utama proyek:

```powershell
# Terminal pertama
npm run dev:backend
```

```powershell
# Terminal kedua
npm run dev:frontend
```

Vite memakai port tetap `5173` dan akan menolak mulai jika port tersebut sudah dipakai. Jika `.env` lama berisi `PORT=5173` atau `APP_ORIGIN` yang berbeda, sesuaikan dengan konfigurasi di atas.

Hentikan aplikasi dengan `Ctrl+C` di terminal. Setelah mengubah `.env`, hentikan lalu jalankan kembali aplikasinya. Jika PowerShell menolak perintah `npm`, gunakan `npm.cmd`.

## Cara frontend terhubung ke backend

Sebelumnya, satu HTTP server Express menyajikan API dan frontend, termasuk Vite middleware saat development. Sekarang alurnya:

```text
Browser → Vite :5173 → React dan gambar bawaan /art
Browser → Express :3001 → /api/v1 → services → repositories → database
Browser → Express :3001 → /uploads (foto lokal)
Browser → Cloudinary → foto yang disimpan di Cloudinary
```

Frontend mengirim request langsung ke `VITE_API_BASE_URL` dengan `credentials: include`. Backend mengizinkan origin frontend melalui `APP_ORIGIN`, mengirim header CORS dengan credentials, serta tetap memeriksa origin, `X-Requested-With`, dan token CSRF untuk request yang mengubah data. Cookie sesi tetap `HttpOnly` dan token CSRF tetap dikirim melalui header `X-CSRF-Token`.

Gunakan hostname yang konsisten: frontend dan API sama-sama memakai `127.0.0.1`, atau sama-sama `localhost`. Port berbeda tetap memungkinkan cookie `SameSite=Lax` pada hostname yang sama. Jangan mencampur frontend `localhost` dengan API `127.0.0.1`. Untuk development, CORS mengizinkan kedua nama loopback pada port frontend yang dikonfigurasi; production hanya mengizinkan `APP_ORIGIN` persis.

## Cara menggunakan aplikasi

1. **Cari trip** di Explore. Gunakan pencarian, pilihan negara, tanggal, dan urutan hasil sesuai kebutuhan. Daftar toko pada kartu ditampilkan satu baris dengan tombol panah, maksimal lima nama dan penanda jumlah toko lainnya.
2. **Buat akun dan masuk** untuk menyimpan trip atau menghubungi jastiper.
3. **Hubungi jastiper** dari detail trip melalui **Chat via WhatsApp**, lalu **Buka WhatsApp**. Riwayat permintaan kontak bisa dilihat di halaman Profil.
4. **Buat trip sendiri** melalui **Buat Trip**. Isi tujuan, jadwal, toko, dan fee, lalu simpan sebagai draf atau publikasikan. Trip buatanmu dan trip favorit ada di **My Trips**.

Foto profil boleh dikosongkan; aplikasi akan menampilkan inisial nama dengan warna yang bisa dipilih. Cover trip yang belum diunggah akan memakai gambar destinasi otomatis.

Tombol **Kembali** tersedia di halaman akun dan halaman lanjutan. Jika halaman dibuka langsung, tombol mengarah ke halaman yang sesuai, misalnya Explore, Login, atau My Trips.

### Memberi ulasan dan foto bukti

Ulasan tersedia dari riwayat kontak di halaman Profil setelah trip selesai. Pengguna harus sudah masuk dan pernah membuka kontak WhatsApp trip tersebut. Setiap akun hanya bisa memberi satu ulasan per trip dan tidak bisa mengulas trip miliknya sendiri.

Status di riwayat kontak menampilkan tanggal mulai bisa memberi ulasan, yaitu sehari setelah tanggal selesai trip pukul 00.00 WIB. Setelah ulasan diizinkan, tombol **Beri Ulasan** muncul; setelah dikirim, status berubah menjadi **Ulasan sudah dikirim**.

Rating 1–5 bintang menilai pengalaman komunikasi dan kejelasan biaya jastiper. Rating di profil jastiper merupakan rata-rata ulasan yang diterima.

Foto bukti bersifat opsional, maksimal tiga foto per ulasan. Foto bisa diperbesar atau dihapus sebelum ulasan dikirim, lalu tampil bersama ulasan di profil jastiper. Foto yang sudah tampil juga bisa dibuka dalam ukuran penuh.

Percakapan, pembayaran, dan kesepakatan dilakukan langsung lewat WhatsApp. Aplikasi mencatat permintaan membuka kontak. Ulasan dan foto merupakan keterangan pengguna; transaksi tidak diperiksa otomatis oleh aplikasi.

## Foto dan gambar

Foto profil, cover trip, dan foto ulasan disimpan di Cloudinary jika ketiga pengaturannya diisi. Kalau semuanya kosong, backend menyimpan foto di folder lokal `jastiphub-backend/storage/uploads/`. Mengisi hanya sebagian pengaturan Cloudinary akan membuat backend menolak mulai berjalan.

Saat Cloudinary aktif, folder upload lokal tidak dibuat. Foto lokal lama yang masih ada tetap bisa dibuka. Upload mendukung JPG, PNG, dan WebP, maksimal 5 MB per foto. Foto ulasan diperkecil bila perlu tanpa memotong isinya.

Respons API untuk foto lokal tetap berupa `/uploads/nama-file.webp`. Saat menampilkan foto, frontend menambahkan origin backend dari `VITE_API_BASE_URL`, termasuk pada foto ulasan ukuran penuh. URL Cloudinary, preview `blob:`/`data:`, dan gambar bawaan tetap memakai alamat aslinya.

Gambar bawaan aplikasi ada di `jastiphub-frontend/public/art/`, misalnya logo, bendera, ikon, dan cover destinasi. Ubah gambar bawaan di folder ini.

## Struktur proyek

Gambaran file dan folder utama beserta kegunaannya:

```text
JastipHub/
  README.md                       # Panduan proyek ini
  package.json                    # Daftar paket dan perintah proyek
  package-lock.json               # Catatan versi paket yang dipasang
  .gitignore                      # File yang diabaikan Git
  eslint.config.js                # Aturan pemeriksaan masalah kode
  .prettierrc.json                 # Aturan perapian kode
  .prettierignore                  # File yang dilewati saat merapikan kode

  jastiphub-backend/
    .env                          # Pengaturan backend, database, dan Cloudinary
    .env.example                  # Contoh isian pengaturan
    src/
      index.js                    # Menjalankan dan menghentikan server
      app.js                      # Menyatukan backend dan mendaftarkan routes
      config.js                   # Membaca pengaturan dari .env
      config/destinations.js      # Daftar negara dan cover destinasi
      routes/                     # Layanan akun, trip, ulasan, dan upload
      services/                   # Proses di balik fitur aplikasi
      security.js                 # Pemeriksaan password dan akses akun
      validation.js               # Memeriksa data yang dikirim pengguna
      utils/                      # Fungsi kecil yang dipakai bersama
      database/
        connection.js             # Menghubungkan aplikasi ke TiDB/MySQL
        init.js                   # Menyiapkan tabel database
        repositories/             # Membaca dan menyimpan data
        migrations/
          001_initial.sql         # Susunan tabel awal, termasuk foto ulasan
          002_remove_account_recovery.js # Menghapus kolom fitur akun yang sudah dihapus

  jastiphub-frontend/
    .env                          # VITE_API_BASE_URL untuk alamat API backend
    .env.example                  # Contoh konfigurasi frontend
    index.html                    # Halaman awal yang memuat aplikasi
    vite.config.js                # Pengaturan saat ngoding dan build
    src/
      main.jsx                    # Memulai React dan menentukan halaman
      styles.css                  # Warna, font, dan aturan tampilan
      data.js                     # Pilihan negara, cover, dan format tampilan
      images.js                   # Memeriksa gambar sebelum diunggah
      pages/                      # Halaman login, Explore, profil, dan trip
      components/                 # Bagian tampilan yang dipakai bersama
        Layout.jsx                # Bagian atas halaman dan navigasi
        UI.jsx                    # Tombol, dialog, tampilan loading, dan tombol kembali
        ReviewPhotos.jsx          # Foto ulasan dan tampilan saat diperbesar
      services/
        api.js                    # Mengirim permintaan ke backend
        store.jsx                 # Data akun dan aksi yang dipakai bersama
        resource-cache.js         # Menyimpan data sementara agar pindah halaman lebih cepat
      utils/avatar.js             # Menentukan inisial dan warna avatar
    public/art/                   # Gambar dan ikon bawaan
      flags/                      # Bendera negara
      covers/                     # Cover destinasi
    dist/                         # Hasil build; dibuat otomatis
      index.html                  # Halaman awal versi hasil build
      assets/                     # JavaScript, CSS, dan font hasil build
      art/                        # Salinan gambar dari public/art/

  tests/
    server-split.test.js          # Pengujian HTTP frontend/backend terpisah
    helpers/database.js           # Database simulasi khusus pengujian
```

## Build untuk hosting

Saat masih mengerjakan proyek, gunakan `npm run dev`. Untuk membuat build frontend:

```powershell
npm run build
```

Build hanya mengemas frontend dan menyalin gambar ke folder `jastiphub-frontend/dist/`. File di dalamnya dibuat otomatis. Kerjakan perubahan di `src/` atau `public/`, lalu build ulang. Untuk memeriksa hasil build secara lokal, jalankan dua perintah berikut di terminal terpisah:

```powershell
# Backend saja; tidak membutuhkan build frontend
npm run start:backend
```

```powershell
# Preview build frontend di http://127.0.0.1:5173
npm run start:frontend
```

`npm start` juga hanya menjalankan backend. `start:frontend` memakai Vite preview untuk pemeriksaan lokal, bukan server production. Preview tetap memasang header keamanan dan CSP yang mengizinkan koneksi API serta gambar dari backend. Untuk hosting production, sajikan `dist/` melalui layanan static hosting dengan fallback SPA ke `index.html`, HTTPS, dan header keamanan setara. CSP perlu mengizinkan origin backend pada `connect-src` dan `img-src`, serta `https://res.cloudinary.com` pada `img-src`.

Untuk backend production, atur `NODE_ENV=production`, `APP_ORIGIN` ke alamat HTTPS frontend, dan `PORT` sesuai hosting. Sebelum build frontend, isi `VITE_API_BASE_URL` dengan URL HTTPS API backend, termasuk `/api/v1`. Nilai frontend dibaca saat build; setelah mengubahnya, build dan deploy ulang.

Jika frontend dan backend berada pada site berbeda, gunakan `COOKIE_SAME_SITE=none` dengan HTTPS pada keduanya; backend memasang cookie `Secure` pada production. Browser dapat memblokir cookie pihak ketiga, jadi deployment dengan subdomain pada site yang sama lebih mudah mempertahankan sesi. Jangan mematikan CSRF atau memakai CORS wildcard untuk mengatasi masalah cookie. Jika backend berada di belakang reverse proxy yang dipercaya, sesuaikan `TRUST_PROXY` dengan jumlah hop proxy tersebut.

Pengaturan tambahan backend tersedia di [config.js](jastiphub-backend/src/config.js).

## Pemeriksaan dan pengujian

```powershell
npm run lint
npm run format:check
npm run build
npm test
```

`npm test` menjalankan Vite dan Express pada port sementara. Pengujian mencakup request frontend ke backend, CORS/preflight, login, cookie sesi, profil, CSRF, upload multipart dan pengambilan foto WebP, serta logout. Route, service, hashing password, dan pemrosesan gambar memakai implementasi asli; database memakai fixture di memori dan file upload memakai folder sementara yang dibersihkan setelah pengujian. Pengujian ini tidak menghubungi database asli atau mengunggah ke Cloudinary, dan cookie jar Node tidak menggantikan pengujian kebijakan cookie pada browser production.

## Daftar perintah

| Perintah                 | Kegunaan                                                 |
| ------------------------ | -------------------------------------------------------- |
| `npm ci`                 | Memasang paket proyek dari daftar versi yang tersimpan   |
| `npm run dev`            | Menjalankan frontend dan backend sekaligus               |
| `npm run dev:frontend`   | Menjalankan Vite pada port 5173                          |
| `npm run dev:backend`    | Menjalankan Express pada port 3001 dengan watch          |
| `npm run db:init`        | Menyiapkan tabel tanpa menyalakan aplikasi               |
| `npm run build`          | Membuat build frontend ke `jastiphub-frontend/dist/`     |
| `npm run build:frontend` | Membuat build frontend secara langsung                   |
| `npm run start:frontend` | Memeriksa build frontend dengan Vite preview :5173       |
| `npm run start:backend`  | Menjalankan backend tanpa frontend                       |
| `npm start`              | Menjalankan backend saja                                 |
| `npm test`               | Menjalankan pengujian HTTP dengan database simulasi      |
| `npm run lint`           | Mencari masalah kode, termasuk import yang tidak dipakai |
| `npm run format`         | Merapikan spasi, indentasi, dan susunan kode             |
| `npm run format:check`   | Memeriksa kerapian kode tanpa mengubah file              |
