# Attaawun Apps – Keuangan & Monitoring Anak Yatim Yayasan Attaawun

PWA berbasis JavaScript + JSON untuk bendahara dan pengurus Yayasan Attaawun.
Data tersimpan di HP. Sinkronisasi antar HP pengurus lewat Cloudflare Pages Function
(`functions/api/sync.js`, Cloudflare Pages Function + D1) dengan data terenkripsi di HP sebelum dikirim.

## Pos bawaan

| Jenis | Pos | Contoh rincian |
|---|---|---|
| Pemasukan | 🤲 Infaq & Sedekah | Kotak Amal, Infaq Jumat, Transfer, QRIS, Hamba Allah |
| Pemasukan | 🕋 Zakat | Zakat Mal, Fitrah, Profesi |
| Pemasukan | 🕌 Wakaf | Wakaf Uang, Bangunan, Al-Qur'an |
| Pemasukan | 💚 Donatur Tetap | Donasi Bulanan, Orang Tua Asuh |
| Pemasukan | 🎁 Hibah & Sponsor | Perusahaan / CSR, Pemerintah, Lembaga |
| Pemasukan | 🏪 Usaha Yayasan | Penjualan, Sewa, SPP / Iuran Santri |
| Pemasukan | 🧩 Pemasukan Lain | Bagi Hasil Bank, Lain-lain |
| Pengeluaran | 📖 Program Pendidikan | TPQ / Tahfidz, Beasiswa, Kitab, Alat Belajar, Seragam |
| Pengeluaran | 🤝 Santunan & Sosial | Yatim, Dhuafa, Sembako, Bencana, Kesehatan |
| Pengeluaran | 📣 Dakwah & Kegiatan | Kajian, PHBI, Ramadhan, Qurban, Konsumsi |
| Pengeluaran | 👥 Honor Pengajar & Pengurus | Pengajar, Pengurus, Marbot, Transport |
| Pengeluaran | 🏢 Operasional | Listrik, Air, Internet, ATK, Admin Bank, Sewa Tempat |
| Pengeluaran | 🏗 Pembangunan & Pemeliharaan | Bangunan, Renovasi, Perabot, Kendaraan |
| Pengeluaran | 📦 Penyaluran Zakat | Fakir Miskin, Amil, Fisabilillah, Ibnu Sabil, Gharim |
| Pengeluaran | 🗂 Lainnya | Tak Terduga, Lain-lain |

Pos bisa ditambah atau dihapus di menu Atur. Anggaran per pos diatur di Atur → Anggaran.

## Deploy ke Vercel (utama, paket Hobby gratis)

Struktur: `public/` (halaman statis), `api/sync.js` & `api/media.js` (Vercel Functions), `lib/` (logika bersama),
`vercel.json` (folder output `public`, rewrite `/api/media/*`, header keamanan). Penyimpanan: **Vercel Blob (private)**
lewat `lib/vercel-blob-store.mjs`; simpanan bersamaan aman karena memakai `ifMatch` (etag).

Sekali saja, di dashboard Vercel:
1. **Add New -> Project -> Import** repo GitHub `saptahan17/attaawun-apps`. Framework Preset: **Other**. Biarkan
   Build Command kosong; Output Directory sudah diatur `vercel.json`. Klik **Deploy**.
2. Project -> **Storage -> Create -> Blob**, pilih akses **Private**, hubungkan ke project (Production, Preview).
   Vercel otomatis menambah `BLOB_READ_WRITE_TOKEN`.
3. Project -> **Settings -> Environment Variables**: tambah `ADMIN_PASSWORD` (Production & Preview).
4. **Deployments -> Redeploy** agar variabel baru terbaca.

Setelah itu setiap perubahan yang dikirim ke branch `main` di GitHub otomatis di-deploy Vercel.
GitHub Actions (`.github/workflows/test.yml`) hanya menjalankan tes.

**Batas paket Hobby (gratis):** Blob 1 GB, **2.000 operasi tulis/bulan**, 10.000 operasi baca/bulan, 10 GB transfer.
Setiap sinkronisasi, simpan konten/donatur, dan tanda "terkirim" broadcast = 1 tulis. Bila kuota habis, Blob
berhenti 30 hari (tidak ada tagihan). Unggah maks **4 MB** per file (batas body Vercel Function 4,5 MB).
Pantau di dashboard Vercel -> Usage.

## Deploy ke Cloudflare Pages (alternatif, paket gratis tanpa kartu)

Struktur: `public/` (halaman), `functions/` (Pages Functions `/api/sync` dan `/api/media/*`), `lib/` (logika bersama),
`wrangler.toml` (project `attaawun-apps`, D1 `DB` = database `attaawun-apps` untuk data, KV `FILES` = `attaawun-files`
untuk file, flag `nodejs_compat`). Penyimpanan: `lib/cf-store.mjs`. Semua paket gratis, tidak perlu kartu.

Sekali saja (login & password diketik sendiri di Terminal, jangan ditempel di chat):

```bash
cd /Users/saptahan/.kiro/crew/workspace/attaawun-finance
npm install
npx wrangler login                                   # buka browser, izinkan akses akun Cloudflare
# D1 & KV sudah dibuat (ID ada di wrangler.toml). Untuk akun lain: npx wrangler d1 create attaawun-apps
#   dan npx wrangler kv namespace create attaawun-files, lalu ganti ID di wrangler.toml
npx wrangler pages project create attaawun-apps --production-branch main
npx wrangler pages secret put ADMIN_PASSWORD --project-name attaawun-apps
npm run deploy:cloudflare
```

Alamat: `https://attaawun-apps.pages.dev`. Update berikutnya: naikkan `CACHE` di `public/sw.js`, lalu `npm run deploy`.
Deploy selalu memakai `--project-name attaawun-apps`, jadi tidak bisa tertukar dengan project lain.

Uji lokal di runtime Cloudflare (D1 & KV lokal): `npm run test:cloudflare`.

Batas paket gratis: D1 5 GB & 100 ribu baris tulis/hari, KV 1 GB & 1.000 tulis/hari (± 1.000 file diunggah per hari),
Pages Functions 100 ribu permintaan/hari. `lib/r2-store.mjs` disimpan bila nanti ingin pindah ke R2.

### Deploy otomatis dari GitHub

`.github/workflows/deploy.yml`: setiap push ke `main` menjalankan `npm test` lalu deploy ke project `attaawun-apps`.
Pull request mendapat deploy pratinjau. Secret repo yang wajib: `CLOUDFLARE_API_TOKEN` dan `CLOUDFLARE_ACCOUNT_ID`.

### Pindah data dari Netlify

Data keuangan & anak yatim tersimpan di masing-masing HP per alamat situs, jadi tidak ikut pindah otomatis:
1. Di HP dengan data terlengkap, buka situs lama (attaawun-finance.netlify.app) -> Atur -> **Backup ke JSON**.
2. Buka `https://attaawun-apps.pages.dev` -> Atur -> **Restore dari JSON**.
3. Atur -> Sinkronisasi Pengurus -> **Buat grup pengurus** (kode baru), lalu HP lain bergabung dengan kode itu.

File Netlify (`netlify/`, `netlify.toml`, `npm run deploy:netlify`) tetap ada sebagai cadangan.

## Sinkronisasi pengurus

- HP bendahara: Atur → Sinkronisasi Pengurus → **Buat grup pengurus**. Muncul kode 20 karakter.
- HP pengurus lain: masukkan kode itu → **Gabung grup**.
- Siapa pun yang memegang kode bisa melihat dan mengubah data, jadi bagikan hanya ke pengurus yang berwenang.
- Data Attaawun Apps memakai kunci penyimpanan dan tempat sinkron sendiri (`attaawun-finance`, `attaawun-sync`), jadi tidak tercampur dengan LK Deki walau dibuka di HP yang sama.

## Laporan

Menu Laporan: ringkasan bulanan, rincian per pos, Anggaran vs Realisasi, unduh PDF
(kop "Yayasan Attaawun") dan ekspor CSV. Backup/restore JSON ada di menu Atur.

## Monitoring Anak Yatim (menu 🧒 Yatim)

- **Data lengkap per anak:** identitas (nama, panggilan, L/P, tempat & tgl lahir, NIK, No. KK, alamat, foto),
  orang tua (status hidup/wafat + tanggal wafat), wali (hubungan, HP/WA, pekerjaan, penghasilan), pendidikan
  (jenjang, kelas, sekolah, hafalan, prestasi), kesehatan, dan program binaan (mulai dibina, status, santunan rutin).
- **Status otomatis** dari data orang tua: Yatim, Piatu, Yatim Piatu, atau Dhuafa.
- **CRUD:** tambah, lihat, ubah, hapus (dengan Batalkan). Menghapus anak ikut menghapus catatannya; transaksi santunan tetap ada.
- **Catatan perkembangan:** kunjungan, pendidikan, hafalan, kesehatan, prestasi, bantuan barang. Anak aktif tanpa catatan
  lebih dari 30 hari ditandai "Pantau".
- **Santunan per anak:** saat mencatat pengeluaran Santunan & Sosial, Program Pendidikan, atau Penyaluran Zakat, pilih nama anak.
- **Bagikan:** profil anak dan ringkasan lewat menu Bagikan HP / WhatsApp. Teksnya tidak memuat NIK, No. KK, alamat, dan HP.
- **PDF:** daftar anak dan profil per anak (NIK/KK disamarkan). **CSV** untuk Excel.
- **Backup & restore data anak** (file `yatim-attaawun-*.json`) terpisah dari backup keuangan; restore menambah/mengganti per anak.
  Backup penuh di menu Atur juga sudah berisi data anak.
- Data anak ikut sinkronisasi pengurus (terenkripsi di HP).

## Media Syiar, Donatur & Broadcast WhatsApp

| Alamat | Isi |
|---|---|
| `/media/` | Halaman publik: dokumentasi kegiatan, syiar & artikel, kajian, pengumuman, laporan penyaluran. Galeri foto, video YouTube/MP4, PDF, tombol bagikan, info donasi. |
| `/admin/` | Panel admin (login password): konten + unggah media, donatur, template pesan, broadcast, profil yayasan. |
| `/api/media/*` | Backend Cloudflare Pages Function `functions/api/media/[[path]].js` + D1 (data) & KV (file). |

**Pengaturan sekali di Cloudflare** (ketik di Terminal, jangan tempel password di chat):

```bash
npx wrangler pages secret put ADMIN_PASSWORD --project-name attaawun-apps
npm run deploy
```

- Unggah: JPG/PNG/WebP/GIF/PDF/MP4, maks 20 MB per file di Cloudflare (4,5 MB bila di Netlify). Foto diperkecil otomatis
  (maks 1600 px). Video panjang: unggah ke YouTube lalu tempel tautannya.
- Konten berstatus **Draft** tidak tampil di publik. Menghapus konten ikut menghapus file-nya.
- Donatur: nomor WA dinormalkan ke 62..., nomor ganda ditolak, import/ekspor CSV (kolom wajib `nama`, `hp`).
  Hanya donatur **aktif** dan **bersedia menerima broadcast** yang bisa dipilih.
- Template memakai kode {nama} {sapaan} {yayasan} {judul} {ringkasan} {link} {rekening} {wa} {tanggal}.
- Broadcast dikirim dari WhatsApp di perangkat admin, satu per satu (tautan wa.me berisi pesan yang sudah terisi).
  Status terkirim/dilewati tersimpan di server, jadi bisa dilanjutkan dari HP lain. Tanpa biaya penyedia.
- Keamanan: login dibatasi 8 percobaan per 15 menit, token berlaku 12 jam (disimpan di sessionStorage), data donatur
  tidak pernah dikirim ke endpoint publik, file diperiksa isinya (bukan hanya ekstensinya).
- Tes: `npm test` (backend dengan Blobs tiruan dan server Blobs lokal, serta logika halaman).
