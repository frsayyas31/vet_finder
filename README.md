# Vet Finder

Prototipe full-stack pencarian klinik hewan dan pemesanan janji pemeriksaan. Antarmuka menggunakan React, Vite, Tailwind CSS, dan Leaflet; API memakai Node.js/Express; data disimpan di MySQL 8.4.

## Kebutuhan fitur

- Mencari klinik berdasarkan nama, area/alamat, dan nama dokter.
- Memfilter klinik darurat 24 jam dan spesialisasi dokter.
- Melihat alamat, nomor telepon, jarak dari lokasi browser, lokasi klinik di peta, dan area jangkauan layanan.
- Melihat spesialisasi dan jadwal praktik dokter per klinik.
- Mengajukan janji pemeriksaan sebagai tamu menggunakan nama/telepon pemilik, nama/jenis hewan, dokter, serta waktu pilihan.
- Memvalidasi bahwa dokter terjadwal di klinik dan waktu yang dipilih berada dalam jadwal; permintaan yang diterima berstatus `PENDING`.
- Layout responsif, navigasi sederhana, dan warna medis bersih putih/teal dengan aksen coral untuk layanan darurat.

## Pemeriksaan kecocokan database

Dump acuan yang dilampirkan sudah mencakup entitas yang diperlukan:

| Fitur | Tabel/kolom acuan |
| --- | --- |
| Lokasi klinik dan jangkauan peta | `clinics.location POINT`, `clinics.service_area POLYGON` |
| Klinik darurat 24 jam | `clinics.emergency_24h` |
| Spesialisasi dokter | `vets.specialization` |
| Jadwal dokter di klinik | `vet_schedules` |
| Permintaan janji temu | `appointments` dan relasi `users`, `vets`, `clinics` |

Model dasarnya sesuai untuk prototipe geospasial. Batasannya: `users` tidak menyimpan email/password sehingga tidak ada autentikasi; booking menggunakan alur tamu. Kolom jadwal dan appointment pada dump mengizinkan `NULL`, jadi API memvalidasi nilai yang wajib untuk transaksi booking. Spesialisasi disimpan sebagai satu teks per dokter (belum berupa katalog many-to-many). Untuk mengikuti tipe spasial pada dump, koordinat seed disimpan sebagai pasangan POINT x/y dalam urutan longitude, latitude; `ST_Distance_Sphere` menghitung jarak dan `ST_AsGeoJSON` menyajikan poligon untuk peta.

`database/vet_finder.sql` menyediakan definisi tabel yang kompatibel dengan struktur dump, index spasial, serta data demo fiktif klinik/dokter/jadwal. Tabel dibuat dengan `IF NOT EXISTS`; impor tidak menghapus tabel yang sudah ada. Seed memakai ID contoh tetap dan `INSERT IGNORE`, sehingga paling cocok untuk database kosong sesuai dump sumber. Data demo bukan informasi klinik nyata.

## Prasyarat dan setup

- Node.js 20+ dan npm.
- MySQL 8.0.16+ (disarankan 8.4) atau MySQL yang disediakan Laragon.
- Koneksi internet untuk tile peta OpenStreetMap. Tanpa tile, data API tetap tersedia tetapi latar peta tidak dimuat.

Impor file database melalui phpMyAdmin (menu **Import**) atau dari terminal MySQL/Laragon:

```text
mysql -u root -p < database\vet_finder.sql
```

Jika password MySQL kosong, hilangkan `-p`. Perintah import di atas menggunakan sintaks shell Command Prompt/Git Bash; di PowerShell gunakan phpMyAdmin atau jalankan `cmd /c "mysql -u root -p < database\vet_finder.sql"`.

### Terminal 1 — backend

```powershell
cd backend
npm install
Copy-Item .env.example .env
npm run dev
```

Sesuaikan `backend/.env` dengan kredensial MySQL Laragon. Default API berjalan pada `http://localhost:4000`; cek koneksi lewat `http://localhost:4000/api/health`.

### Terminal 2 — frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Buka URL yang ditampilkan Vite (default `http://localhost:5173`). Ubah `VITE_API_URL` di `frontend/.env` jika API menggunakan alamat lain.

## Endpoint API

- `GET /api/health` — status koneksi MySQL.
- `GET /api/clinics?search=&specialization=&emergency24h=true&lat=&lng=&radiusKm=` — pencarian klinik/filter/jarak; pasangan koordinat harus dikirim bersama.
- `GET /api/clinics/:clinicId` — informasi klinik serta dokter dan jadwalnya.
- `GET /api/specializations` — daftar spesialisasi yang tersedia.
- `POST /api/appointments` — membuat booking tamu. Body JSON: `fullName`, `phoneNumber`, `clinicId`, `vetId`, `petName`, `petType`, `visitDate` (`YYYY-MM-DDTHH:mm`).

## Struktur

```text
backend/      API Express dan koneksi MySQL (port 4000)
frontend/     React + Tailwind + peta Leaflet (port 5173)
database/     Skema dan seed data MySQL
```
