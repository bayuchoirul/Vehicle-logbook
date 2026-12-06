# 🚗 Vehicle Logbook

Aplikasi web pencatat riwayat operasional kendaraan berbasis **Progressive Web App (PWA)** yang ringan, cepat, dan modern. Dibangun menggunakan **Vanilla JavaScript (ES Modules)** tanpa *framework* frontend yang berat, dipadukan dengan **Tailwind CSS v4** untuk antarmuka dan **Supabase** sebagai *backend* serta basis data.

![Vanilla JS](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)
![Supabase](https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Ready-5A0FC8?style=flat-square&logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

---

## ✨ Fitur Utama

* **Autentikasi Pengguna:** Sistem pendaftaran dan masuk (*login*) yang terintegrasi dengan Supabase Auth.
* **Dashboard Ringkasan (`index.html`):** Pemantauan metrik utama kendaraan (total jarak tempuh, riwayat terkini, dan ringkasan operasional) serta formulir pencatatan cepat.
* **Analisis Konsumsi BBM (`analytics/fuel_consumption.py`):** Mesin analitik Python yang menghitung konsumsi secara rinci dengan metode *full-to-full*: km/L berbobot jarak, L/100 km, biaya per km, tren regresi linear, rekap bulanan, efisiensi per merek BBM, proyeksi jarak per tangki, dan temuan otomatis. Hasilnya tampil di dashboard.
* **Riwayat Lengkap & Ekspor CSV (`logs.html`):** Tabel riwayat perjalanan dan catatan kendaraan yang terstruktur dengan fitur unduh laporan ke format `.csv`.
* **Aturan & Internal Komponen (`components.html`):** Daftar aturan interval KM/bulan, ambang peringatan, dan deskripsi tiap komponen, lengkap dengan pengingat servis yang dihitung dari riwayat log servis terakhir.
* **Validasi Odometer Otomatis:** Menggunakan *database trigger* di PostgreSQL/Supabase untuk menjaga konsistensi pencatatan angka odometer.
* **Keamanan Tingkat Baris (RLS):** Isolasi data ketat menggunakan *Row Level Security* Supabase sehingga pengguna hanya dapat mengakses dan mengelola data miliknya sendiri.
* **Dukungan PWA & Offline Shell:** Dilengkapi `manifest.webmanifest` dan *Service Worker* (`sw.js`) agar aplikasi dapat diinstal di perangkat (*mobile/desktop*) serta tetap memuat kerangka antarmuka saat koneksi terputus.

---

## 🛠️ Tech Stack & Arsitektur

Proyek ini menerapkan pola arsitektur berlapis (*Layered Architecture*) dengan pemisahan tanggung jawab yang jelas antara tampilan (*Views*), pengendali interaksi (*Controllers*), layanan API (*Services*), dan fungsi utilitas (*Utilities*):

* **Frontend:** HTML5 (*Multi-Page Application*), Vanilla JavaScript (ES Modules), Tailwind CSS v4.
* **Type Checking Tanpa Build Step Kompleks:** Memanfaatkan `jsconfig.json` (`checkJs`) dan anotasi JSDoc pada `js/types.js` untuk menjaga keamanan tipe data di JavaScript murni.
* **Backend & Database:** Supabase (PostgreSQL, Auth, Row Level Security, Database Triggers).
* **Testing:** *Test runner* bawaan Node.js (`node:test`) untuk JavaScript dan `unittest` bawaan Python untuk mesin analitik, keduanya tanpa dependensi eksternal.
* **Deployment:** Dikonfigurasi untuk Vercel (`vercel.json`) dengan injeksi variabel lingkungan otomatis saat proses *build*.

---

## 📁 Struktur Proyek

```text
vehicle-logbook/
├── api/
│   ├── nearby-stations.js         # Serverless proxy Overpass/Nominatim untuk pencarian SPBU
│   ├── oil-reminder.js            # Cron harian pengingat oli H-3 via WhatsApp
│   └── fuel-consumption.py        # Endpoint Python analisis konsumsi BBM
├── analytics/
│   ├── fuel_consumption.py        # Mesin analitik konsumsi BBM (stdlib saja)
│   └── tests/
│       ├── test_fuel_consumption.py    # Unit test mesin analitik
│       └── test_api_fuel_consumption.py # Unit test kontrak endpoint
├── css/
│   └── output.css                 # Output hasil compile Tailwind CSS
├── database/
│   └── schema.sql                 # Skema tabel, trigger odometer & RLS policies Supabase
├── js/
│   ├── config.js                  # Dihasilkan otomatis oleh scripts/build-config.js
│   ├── types.js                   # JSDoc typedefs untuk checkJs
│   ├── controllers/
│   │   ├── dashboard/
│   │   │   ├── fuel-consumption.js # Kartu analisis BBM dari endpoint Python
│   │   │   ├── modals.js          # Handler modal & form dashboard
│   │   │   ├── monthly-report.js  # Laporan bulanan BBM & servis
│   │   │   ├── nearby-stations.js # Kartu pencarian SPBU terdekat
│   │   │   └── renderers.js       # Renderer KPI, grafik & pengingat
│   │   ├── components/
│   │   │   └── rules-view.js      # Kartu pengingat servis & grup aturan komponen
│   │   ├── shared/
│   │   │   └── oil-reminder-view.js  # Kartu pengingat oli H-3 (dipakai dashboard & komponen)
│   │   ├── dashboard-controller.js
│   │   ├── components-controller.js   # Halaman aturan komponen & pengingat dari riwayat log
│   │   ├── login-controller.js
│   │   └── logs-controller.js
│   ├── services/
│   │   ├── auth-service.js
│   │   ├── nearby-station-service.js  # Klien pencarian SPBU + fallback riwayat
│   │   ├── supabase-client.js
│   │   └── vehicle-service.js
│   └── utils/
│       ├── component-rules.js     # Inferensi tipe motor & evaluasi keausan komponen
│       ├── date.js                # Helper kalender & format tanggal Indonesia
│       ├── dom.js
│       ├── metrics.js
│       ├── oil-reminder.js        # Jadwal oli bulanan + pengingat H-3 WhatsApp
│       ├── service-reminders.js   # Pengingat servis per komponen dari riwayat log
│       ├── station-finder.js      # Parsing Overpass, jarak & tautan Google Maps
│       └── ui-tokens.js           # Sumber tunggal palet status, badge & tile
├── scripts/
│   └── build-config.js            # Generator js/config.js dari ENV
├── src/
│   └── input.css                  # Entry point Tailwind CSS v4
├── tests/
│   ├── api-nearby-stations.test.js  # Unit test handler serverless SPBU
│   ├── component-rules.test.js      # Unit test aturan komponen
│   ├── components-view.test.js      # Unit test render kartu komponen
│   ├── date.test.js                 # Unit test helper tanggal
│   ├── fuel-consumption-view.test.js # Unit test render kartu analisis BBM
│   ├── metrics.test.js              # Unit test kalkulasi metrik & laporan
│   ├── oil-reminder.test.js         # Unit test jadwal oli bulanan & H-3
│   ├── service-reminders.test.js    # Unit test pengingat servis dari riwayat log
│   └── station-finder.test.js       # Unit test pencarian SPBU
├── index.html                     # Dashboard utama
├── logs.html                      # Tabel riwayat lengkap + edit/hapus log
├── components.html                # Aturan & internal komponen + pengingat servis dari riwayat log
├── login.html                     # Halaman login & registrasi
├── manifest.webmanifest           # Konfigurasi PWA
├── sw.js                          # Service Worker offline shell
├── package.json
├── jsconfig.json
└── vercel.json
```

---

## 🚀 Prasyarat

Sebelum menjalankan proyek ini secara lokal, pastikan Anda telah menyiapkan:

1. **Node.js** versi `18.x` atau lebih baru (diperlukan untuk dukungan *native* `node:test` dan CLI Tailwind CSS v4).
2. Akun dan proyek aktif di **[Supabase](https://supabase.com/)**.
3. Ekstensi *local static server* (seperti VS Code Live Server, `npx serve`, atau sejenisnya).

---

## ⚙️ Instalasi & Konfigurasi Lokal

### 1. Clone Repositori
```bash
git clone https://github.com/bayuchoirul/Vehicle-logbook.git
cd Vehicle-logbook
```

### 2. Instal Dependensi
Instal dependensi pengembangan (seperti Tailwind CSS CLI) yang terdaftar pada `package.json`:
```bash
npm install
```

### 3. Konfigurasi Database Supabase
1. Buka dashboard proyek Anda di **Supabase**.
2. Masuk ke menu **SQL Editor**.
3. Salin seluruh isi file `database/schema.sql`, tempel ke editor, lalu jalankan (*Run*) untuk membuat tabel, *trigger* odometer, dan kebijakan *Row Level Security (RLS)*.

### 4. Konfigurasi Environment Variables
Buat file `.env` di direktori utama (*root*) proyek dan isi kredensial proyek Supabase Anda:
```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your-public-anon-key
```

Setelah itu, jalankan skrip generator konfigurasi untuk menghasilkan file `js/config.js`:
```bash
node scripts/build-config.js
```

### 5. Compile Tailwind CSS
Kompilasi `src/input.css` menjadi `css/output.css`:
```bash
npm run build
# atau secara manual menggunakan Tailwind CLI:
npx @tailwindcss/cli -i ./src/input.css -o ./css/output.css
```

### 6. Jalankan Aplikasi
Buka direktori proyek menggunakan server HTTP lokal (misalnya `npx serve .`) dan akses melalui peramban di `http://localhost:3000`.

---

## 🧪 Pengujian (Testing)

Proyek ini menggunakan modul bawaan Node.js (`node:test`) untuk menguji logika kalkulasi metrik, helper tanggal, aturan komponen, pencarian SPBU, render kartu, dan handler serverless JavaScript. Mesin analitik Python diuji dengan `unittest` bawaan Python.

```bash
npm test              # unit test JavaScript
npm run test:python   # unit test mesin analitik Python
npm run test:all      # keduanya
```

Untuk memeriksa keamanan tipe JSDoc pada seluruh berkas JavaScript tanpa menghasilkan *build*:

```bash
npm run typecheck
```

---

## ⛽ Analisis Konsumsi BBM (Python)

Perhitungan konsumsi BBM dijalankan oleh mesin Python di `analytics/fuel_consumption.py` dan ditampilkan pada kartu **Konsumsi BBM — Analisis Rinci** di dashboard.

### Metode full-to-full

Konsumsi hanya diukur antar dua pengisian **full tank**, karena isi parsial tidak bisa menunjukkan berapa liter yang benar-benar terbakar. Liter dari isi parsial tetap diakumulasikan ke segmen berikutnya.

```text
Segmen = (odometer full tank berikutnya − odometer full tank sebelumnya)
km/L   = jarak segmen ÷ total liter (termasuk akumulasi isi parsial)
```

### Yang dihitung

| Keluaran | Keterangan |
| --- | --- |
| `efficiency.km_per_liter` | Rata-rata berbobot jarak, bukan rata-rata sederhana per segmen |
| `efficiency.liters_per_100km` | Konsumsi per 100 km |
| `efficiency.km_per_liter_best/worst/median/stdev` | Sebaran efisiensi antar segmen |
| `efficiency.confidence` | `high` (≥5 segmen), `medium` (≥3), `low`, atau `none` |
| `cost.cost_per_km` / `cost_per_100km` | Biaya bahan bakar per kilometer |
| `trend` | Regresi linear km/L per segmen: arah, slope, perubahan %, R² |
| `monthly` | Liter, biaya, jarak, dan km/L per bulan |
| `brands` | Efisiensi per merek BBM, diurutkan terbaik |
| `projection` | Jarak per tangki, biaya bulanan, estimasi biaya tahunan |
| `insights` | Temuan otomatis (boros, tren menurun, isi parsial, selisih harga) |

### Menjalankan dari CLI

```bash
echo '{"fuelLogs":[],"vehicle":{"tank_capacity_liters":5},"today":"2026-12-06"}' \
  | python analytics/fuel_consumption.py -
```

### Endpoint

`api/fuel-consumption.py` adalah Vercel Python function yang membungkus mesin tersebut.

```bash
curl -X POST https://your-app.vercel.app/api/fuel-consumption \
  -H "Content-Type: application/json" \
  -d '{"fuelLogs":[],"vehicle":null,"today":"2026-12-06"}'
```

Dashboard memanggil endpoint ini dan menyimpan hasil terakhir di `localStorage`, sehingga analisis tetap tampil saat offline. Bila endpoint belum tersedia (misalnya saat membuka berkas HTML langsung tanpa Vercel), kartu menampilkan status **tidak tersedia** alih-alih angka palsu.

---

## 🔔 Pengingat Ganti Oli Bulanan (H-3 via WhatsApp)

Setiap kendaraan memiliki jadwal ganti oli mesin **bulanan**. Jadwal dihitung dari catatan servis oli terakhir:

- Contoh: ganti oli **1 Desember 2026** → jatuh tempo berikutnya **1 Januari 2027**.
- Pengingat **H-3** dijadwalkan **29 Desember 2026**.
- Jika ada catatan oli baru, jadwal otomatis bergeser satu bulan dari tanggal tersebut.

### Alur eskalasi

Pengingat tidak berhenti di satu kali kirim. Cron harian mengirim pada setiap tahap, dan tiap tahap hanya dikirim sekali per tanggal jatuh tempo:

| Tahap | Kapan | Isi pesan |
| --- | --- | --- |
| `h3` | 3 hari sebelum jatuh tempo | "Pengingat Ganti Oli Mesin" |
| `h1` | 1 hari sebelum jatuh tempo | "Status: jatuh tempo BESOK" |
| `due` | Hari jatuh tempo | "Jadwal Ganti Oli Mesin HARI INI" |
| `overdue` | Setelah jatuh tempo, diulang tiap 3 hari | "Oli Mesin TERLAMBAT Diganti" |

Pengingat terlambat diulang agar tidak hilang begitu saja saat diabaikan. Jarak pengulangan diatur lewat `OIL_REMINDER_OVERDUE_REPEAT_DAYS`.

### Menutup siklus

Kartu pengingat di dashboard punya tombol **Sudah Ganti Oli** yang langsung membuka modal Catat Servis dengan kategori oli mesin terpilih. Begitu log tersimpan, jadwal berikutnya otomatis dihitung ulang dan penghitung tahap kembali ke nol.

### Oli gardan bukan oli mesin

Log berjudul "Ganti Oli Gardan", "Oli Transmisi", atau "Gear Oil" **tidak** mereset jadwal oli mesin, karena keduanya komponen berbeda. Log gabungan seperti "Ganti Oli Mesin & Gardan" tetap dihitung sebagai oli mesin.

Komponen yang terlibat:

| Berkas | Fungsi |
| --- | --- |
| `js/utils/oil-reminder.js` | Jadwal bulanan, tahap eskalasi, progres, dan teks pesan WhatsApp |
| `js/controllers/shared/oil-reminder-view.js` | Kartu pengingat dengan progres dan tombol aksi |
| `api/oil-reminder.js` | Endpoint cron harian yang mengirim WhatsApp dan mencatat tahap |
| `reminder_dispatch_log` | Penanda tahap yang sudah terkirim agar tidak dobel |

### Konfigurasi

1. Jalankan ulang `database/schema.sql` di Supabase SQL Editor. Skrip ini menambahkan kolom `vehicles.whatsapp_number`, `vehicles.oil_change_interval_months`, dan tabel `reminder_dispatch_log`.
2. Isi Environment Variables di Vercel:
   - `SUPABASE_SERVICE_ROLE_KEY` — dibutuhkan cron untuk membaca data lintas pengguna.
   - `CRON_SECRET` — Vercel Cron otomatis mengirim `Authorization: Bearer <CRON_SECRET>`.
   - `WHATSAPP_PROVIDER` — `fonnte` (default) atau `callmebot`.
   - `WHATSAPP_API_TOKEN` — token Fonnte, atau `WHATSAPP_CALLMEBOT_APIKEY` untuk CallMeBot.
   - `OIL_REMINDER_LEAD_DAYS` — default `3`.
   - `OIL_REMINDER_OVERDUE_REPEAT_DAYS` — default `3`, jarak pengingat ulang saat terlambat.
3. Isi **Nomor WhatsApp Pengingat** pada modal Tambah/Edit Kendaraan.

`vercel.json` sudah menjadwalkan cron harian `0 1 * * *` (08:00 WIB) ke `/api/oil-reminder`. Untuk memeriksa jadwal tanpa mengirim pesan:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-app.vercel.app/api/oil-reminder?preview=1&today=2026-12-29"
```

Tombol **Kirim WhatsApp** pada kartu pengingat membuka `wa.me` dengan pesan yang sudah terisi, sehingga tetap bisa dipakai tanpa provider otomatis.

---

## 🌐 Deployment ke Vercel

Repositori ini telah dilengkapi dengan berkas konfigurasi `vercel.json`. Untuk melakukan *deployment*:

1. Hubungkan repositori GitHub ini ke dasbor **Vercel**.
2. Tambahkan **Environment Variables** (`SUPABASE_URL` dan `SUPABASE_ANON_KEY`) pada pengaturan proyek Vercel.
3. Pastikan *Build Command* menjalankan skrip `node scripts/build-config.js` serta kompilasi CSS sebelum proses *deploy* selesai.

---

## 🤝 Kontribusi

Kontribusi selalu terbuka! Jika Anda menemukan *bug* atau memiliki ide peningkatan fitur:
1. *Fork* repositori ini.
2. Buat *branch* fitur baru (`git checkout -b fitur/nama-fitur`).
3. *Commit* perubahan Anda (`git commit -m 'Menambahkan fitur baru'`).
4. *Push* ke *branch* tersebut (`git push origin fitur/nama-fitur`).
5. Buat *Pull Request*.

---

## 📄 Lisensi

Proyek ini didistribusikan di bawah lisensi **MIT**. Silakan lihat berkas `LICENSE` (jika tersedia) untuk informasi lebih lanjut.