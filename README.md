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
* **Dashboard Ringkasan (`index.html`):** Tata letak mobile-first yang dirombak: hero gradien berisi efisiensi utama dan dua aksi cepat (Isi BBM / Catat Servis), strip empat metrik ringkas dua kolom di ponsel, pengingat dan aktivitas terbaru di atas, serta bagian analitik berat dilipat dalam `<details>` yang tertutup di ponsel dan terbuka otomatis di layar lebar. Navigasi utama pindah ke tab bar bawah pada ponsel.
* **Mode Gelap:** Tema terang/gelap mengikuti preferensi sistem secara default, dapat diganti lewat tombol di header, disimpan di `localStorage`, dan diterapkan sebelum paint pertama sehingga tidak ada kedipan putih. Seluruh permukaan, badge status, dan kartu yang dibuat JavaScript memiliki varian `dark:`.
* **Isi BBM Offline (`js/services/offline-queue.js`):** Catatan BBM (dan servis) yang diisi tanpa koneksi disimpan di `localStorage`, bukan gagal. Saat koneksi kembali, antrean disinkronkan otomatis ke Supabase lewat event `online`, tombol *Sinkronkan*, atau saat halaman dimuat. Panel *Catatan Menunggu Sinkronisasi* menampilkan tiap entri beserta percobaan gagal dan tombol hapus. `flushQueue` dijaga satu proses berjalan agar data tidak terkirim ganda.
* **Catat Perjalanan A → B (`js/services/vehicle/trips.js`):** Tombol *Tambah Perjalanan* di hero dashboard membuka modal untuk mencatat rute dari titik A ke titik B: asal, tujuan, jarak (km), tanggal, odometer awal/akhir (opsional), dan catatan. Setiap perjalanan disimpan di tabel `trips` Supabase, ikut antrean offline saat tanpa koneksi, lalu diringkas menjadi jumlah perjalanan, total & rata-rata jarak, rute tersering, tren biaya BBM per km per bulan, dan estimasi liter/biaya tiap perjalanan memakai efisiensi kendaraan yang terukur. Tren biaya per km memakai belanja BBM nyata per bulan dibagi jarak tempuh bulan itu, sehingga arah tren (membaik/memburuk) benar-benar bergerak.
* **Analisis Konsumsi BBM (`analytics/fuel_consumption.py`):** Mesin analitik Python yang menghitung konsumsi secara rinci dengan metode *full-to-full*: km/L berbobot jarak, L/100 km, biaya per km, tren regresi linear, rekap bulanan, efisiensi per merek BBM, distribusi & persentil, konsistensi, deteksi segmen menyimpang, perbandingan periode, tren harga per liter, profil per hari, skor efisiensi A–E, proyeksi jarak/biaya per tangki, dan temuan otomatis. Hasilnya tampil di dashboard.
* **Riwayat Lengkap & Ekspor CSV (`logs.html`):** Log BBM dan log servis digabung dalam satu tampilan kronologis (dikelompokkan per bulan) dengan badge jenis, ringkasan biaya, pencarian gabungan, filter rentang tanggal, serta mode kalender. Tersedia fitur unduh laporan ke format `.csv`.
* **Backup & Restore JSON (`logs.html`):** Seluruh kendaraan, log BBM, dan log servis dapat diunduh dalam satu file JSON lalu dipulihkan kapan saja. Pemulihan membuat ulang kendaraan lebih dulu dan memetakan ulang relasi log ke ID kendaraan baru, dengan validasi skema dan progres per tahap.
* **Aturan & Internal Komponen (`components.html`):** Daftar aturan interval KM/bulan, ambang peringatan, dan deskripsi tiap komponen, lengkap dengan pengingat servis yang dihitung dari riwayat log servis terakhir.
* **Validasi Odometer Otomatis:** Menggunakan *database trigger* di PostgreSQL/Supabase untuk menjaga konsistensi pencatatan angka odometer.
* **Keamanan Tingkat Baris (RLS):** Isolasi data ketat menggunakan *Row Level Security* Supabase sehingga pengguna hanya dapat mengakses dan mengelola data miliknya sendiri.
* **Dukungan PWA & Offline Shell:** Dilengkapi `manifest.webmanifest` dan *Service Worker* (`sw.js`) agar aplikasi dapat diinstal di perangkat (*mobile/desktop*) serta tetap memuat kerangka antarmuka saat koneksi terputus.
* **Scan Struk Otomatis (OCR):** Foto struk SPBU atau nota bengkel, lalu total bayar, harga per liter, liter, tanggal, odometer, nama SPBU/bengkel, dan kategori servis terisi sendiri sebelum disimpan.
* **Mode Offline Penuh:** Catatan BBM dan servis yang dibuat tanpa sinyal disimpan di perangkat, ditandai di banner dashboard, lalu disinkronkan otomatis begitu koneksi kembali.
* **Pengingat Multi-Kanal:** Selain WhatsApp, cron yang sama dapat mengirim ke Telegram, dan dashboard menampilkan notifikasi browser untuk pengingat yang jatuh tempo.
* **Prediksi Perawatan & TCO:** Estimasi tanggal ganti tiap komponen dari rata-rata km/hari, plus Total Cost of Ownership per km, biaya bulanan, dan proyeksi tahunan.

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
│   ├── oil-reminder.js            # Handler cron: orkestrasi kanal & respons HTTP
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
│   │   │   ├── dialogs/           # Satu modul per modal
│   │   │   │   ├── shared.js              # Konteks dialog, saveOrQueue, preview liter
│   │   │   │   ├── vehicle-dialogs.js     # Tambah/edit kendaraan
│   │   │   │   ├── fuel-dialog.js         # Catat pengisian BBM
│   │   │   │   ├── maint-dialog.js        # Catat servis
│   │   │   │   ├── trip-dialog.js         # Catat perjalanan A → B
│   │   │   │   └── tax-dialog.js          # Pembayaran pajak STNK / plat 5 tahunan
│   │   │   ├── views/             # Satu modul per bagian dashboard
│   │   │   │   ├── form-options.js        # Opsi BBM/kategori & hint interval
│   │   │   │   ├── reminders.js           # Pengingat servis/oli/pajak + prediksi & TCO
│   │   │   │   ├── charts.js              # Grafik belanja, tren km/L, merek BBM
│   │   │   │   ├── operational-cost.js    # Breakdown Rp/km
│   │   │   │   ├── trips.js               # Ringkasan, tren biaya/km & daftar perjalanan
│   │   │   │   └── activity.js            # Aktivitas terakhir
│   │   │   ├── fuel-consumption/  # Kartu analisis BBM dari endpoint Python
│   │   │   │   ├── cache.js               # Cache analisis per kendaraan
│   │   │   │   ├── api.js                 # Klien endpoint /api/fuel-consumption
│   │   │   │   ├── chart.js               # Grafik SVG beraksis + garis rata-rata
│   │   │   │   └── body.js                # Markup laporan analisis
│   │   │   ├── fuel-consumption.js # Section + status + re-export
│   │   │   ├── modals.js          # Registry dialog (wiring saja)
│   │   │   ├── monthly-report.js  # Laporan bulanan BBM & servis
│   │   │   ├── nearby-stations.js # Kartu pencarian SPBU terdekat
│   │   │   ├── notifications.js   # Tombol izin notifikasi browser
│   │   │   ├── offline-sync.js    # Banner offline + sinkronisasi antrean
│   │   │   ├── receipt-scan.js    # Tombol scan struk & pengisian field
│   │   │   ├── reminder-notifications.js # Notifikasi dari data pengingat
│   │   │   └── renderers.js       # Composition root dashboard + re-export views
│   │   ├── components/
│   │   │   └── rules-view.js      # Kartu pengingat servis & grup aturan komponen
│   │   ├── shared/
│   │   │   └── oil-reminder-view.js  # Kartu pengingat oli H-3 (dipakai dashboard & komponen)
│   │   ├── dashboard-controller.js    # State dashboard + pemuatan data
│   │   ├── components-controller.js   # Halaman aturan komponen & pengingat dari riwayat log
│   │   ├── login-controller.js
│   │   └── logs-controller.js
│   ├── server/                    # Dipakai handler cron (Node, tanpa DOM)
│   │   ├── reminder-config.js     # Pembacaan ENV & konstanta jadwal
│   │   ├── reminder-channels.js   # Pengiriman WhatsApp (Fonnte/CallMeBot) & Telegram
│   │   └── supabase-rest.js       # REST Supabase, dispatch log & query kendaraan
│   ├── services/
│   │   ├── vehicle/               # Akses data per domain
│   │   │   ├── shared.js          # Helper sanitasi & unwrap Supabase
│   │   │   ├── vehicles.js        # CRUD kendaraan
│   │   │   ├── fuel-logs.js       # CRUD catatan BBM
│   │   │   ├── maintenance-logs.js # CRUD catatan servis
│   │   │   ├── trips.js           # CRUD perjalanan A → B
│   │   │   ├── active-logs.js     # Muat log BBM + servis sekali jalan (allSettled)
│   │   │   ├── backup.js          # Ekspor & pulihkan seluruh data akun (JSON)
│   │   │   └── catalog.js         # Harga BBM & katalog aturan komponen
│   │   ├── auth-service.js
│   │   ├── nearby-station-service.js  # Klien pencarian SPBU + fallback riwayat
│   │   ├── notification-service.js    # Notifikasi browser + dedupe harian
│   │   ├── ocr-service.js         # Pemuat Tesseract.js
│   │   ├── offline-queue.js       # Antrean catatan offline
│   │   ├── supabase-client.js
│   │   └── vehicle-service.js     # Barrel re-export services/vehicle/*
│   └── utils/
│       ├── receipt/               # Parser struk per tanggung jawab
│       │   ├── types.js           # Typedef hasil parsing
│       │   ├── text.js            # Normalisasi teks, angka & tanggal
│       │   ├── keywords.js        # Katalog kata kunci & deteksi jenis struk
│       │   ├── labels.js          # Pemindaian angka setelah label
│       │   ├── fuel.js            # Ekstraksi struk SPBU
│       │   └── workshop.js        # Ekstraksi nota bengkel
│       ├── component-rules.js     # Inferensi tipe motor & evaluasi keausan komponen
│       ├── admin-guard.js         # Gerbang akses Admin bersama antar halaman
│       ├── backup.js              # Bangun, validasi & ringkas payload backup JSON
│       ├── collapsible.js         # Bagian dashboard lipat (<details>) per breakpoint
│       ├── theme.js               # Mode terang/gelap: simpan, terapkan, toggle
│       ├── date.js                # Helper kalender & format tanggal Indonesia
│       ├── dom.js
│       ├── forecast.js            # Km/hari, prediksi tanggal ganti & TCO
│       ├── format.js              # formatIDR/formatNumber/parseNumericInput
│       ├── log-timeline.js        # Gabungan log BBM + servis jadi satu timeline kronologis
│       ├── page-state.js          # Bentuk state bersama halaman ber-scope kendaraan
│       ├── metrics.js             # Telemetri, belanja bulanan, merek BBM (barrel)
│       ├── monthly-report.js      # Ringkasan, teks & CSV laporan bulanan
│       ├── oil-reminder.js        # Jadwal oli bulanan + pengingat H-3 WhatsApp
│       ├── receipt-parser.js      # Barrel parser struk + parseReceipt()
│       ├── service-reminders.js   # Pengingat servis per komponen dari riwayat log
│       ├── station-finder.js      # Parsing Overpass, jarak & tautan Google Maps
│       ├── tax-reminders.js       # Pengingat pajak STNK & plat 5 tahunan
│       ├── trip-analytics.js      # Ringkasan, tren biaya/km & estimasi BBM perjalanan
│       └── ui-tokens.js           # Sumber tunggal palet status, badge & tile
├── scripts/
│   ├── build-config.js            # Generator js/config.js dari ENV
│   ├── preview-server.mjs         # Server statis lokal + /preview tanpa login
│   ├── preview-dashboard.js       # Data contoh untuk pemeriksaan visual
│   ├── capture.mjs                # Screenshot full-page via CDP pada lebar tertentu
│   └── measure-overflow.mjs       # Deteksi elemen yang meluber dari viewport
├── src/
│   └── input.css                  # Entry point Tailwind CSS v4
├── tests/
│   ├── api-nearby-stations.test.js  # Unit test handler serverless SPBU
│   ├── api-oil-reminder.test.js     # Unit test handler cron & kanal pengingat
│   ├── backup.test.js               # Unit test payload, validasi & nama file backup
│   ├── collapsible.test.js          # Unit test bagian dashboard lipat
│   ├── component-rules.test.js      # Unit test aturan komponen
│   ├── components-view.test.js      # Unit test render kartu komponen
│   ├── date.test.js                 # Unit test helper tanggal
│   ├── forecast.test.js             # Unit test prediksi perawatan & TCO
│   ├── fuel-consumption-view.test.js # Unit test render kartu analisis BBM
│   ├── fuel-consumption-advanced.test.js # Unit test grafik & kartu analitik lanjutan
│   ├── metrics.test.js              # Unit test kalkulasi metrik & laporan
│   ├── notification-service.test.js # Unit test notifikasi browser
│   ├── offline-fuel-flow.test.js     # Unit test alur offline → antre → sync BBM
│   ├── offline-queue.test.js        # Unit test antrean offline
│   ├── oil-reminder.test.js         # Unit test jadwal oli bulanan & H-3
│   ├── receipt-parser.test.js       # Unit test parser struk BBM & bengkel
│   ├── service-reminders.test.js    # Unit test pengingat servis dari riwayat log
│   ├── shared-state.test.js         # Unit test guard admin & factory state bersama
│   ├── station-finder.test.js       # Unit test pencarian SPBU
│   ├── theme.test.js                # Unit test mode gelap: simpan, resolusi & terapkan
│   └── ui-tokens.test.js            # Unit test palet status
├── index.html                     # Dashboard utama
├── logs.html                      # Riwayat gabungan BBM + servis (list/kalender) + edit/hapus log
├── components.html                # Aturan & internal komponen + pengingat servis dari riwayat log
├── login.html                     # Halaman login & registrasi
├── manifest.webmanifest           # Konfigurasi PWA
├── sw.js                          # Service Worker offline shell
├── package.json
├── jsconfig.json
└── vercel.json
```

### Aturan penataan modul

- **Barrel re-export** (`metrics.js`, `renderers.js`, `modals.js`, `vehicle-service.js`, `receipt-parser.js`) menjaga satu jalur import stabil, sementara implementasinya dipecah per domain. Tambah fitur baru di modul domainnya, bukan di barrel.
- **`js/server/`** hanya untuk kode Node yang dipakai handler di `api/`; jangan mengimpor DOM di sana.
- **`views/` dan `dialogs/`** masing-masing satu berkas per bagian UI, sehingga perubahan satu kartu/modal tidak menyentuh yang lain.
- Simbol yang hanya dipakai di dalam berkasnya sendiri tidak diekspor, agar permukaan API tetap kecil.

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
3. Salin seluruh isi file `database/schema.sql`, tempel ke editor, lalu jalankan (*Run*) untuk membuat tabel, *trigger* odometer, dan kebijakan *Row Level Security (RLS)*. Jalankan ulang skrip ini setiap kali ada tabel baru — skrip bersifat idempoten (`IF NOT EXISTS`), jadi aman diulang. Versi terbaru menambahkan tabel `trips` beserta indeks dan kebijakan RLS-nya.

### 4. Konfigurasi Environment Variables
Buat file `.env` di direktori utama (*root*) proyek dan isi kredensial proyek Supabase Anda:
```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_ANON_KEY=your-public-anon-key
APP_ORIGIN=https://your-app.vercel.app
```

`APP_ORIGIN` bersifat opsional. Isi dengan origin kanonik aplikasi; tautan reset password yang mendarat di domain lain (mis. Site URL Supabase) akan dialihkan ke origin ini.

Setelah itu, jalankan skrip generator konfigurasi untuk menghasilkan file `js/config.js`:
```bash
node scripts/build-config.js
```

#### Konfigurasi URL Autentikasi (wajib untuk reset password)

Supabase hanya menghormati `redirect_to` yang terdaftar. Jika origin aplikasi tidak ada di daftar izin, Supabase **mengabaikan** `redirect_to` dan memakai **Site URL** proyek, sehingga tautan reset password mendarat di domain lain.

Buka **Supabase Dashboard → Authentication → URL Configuration**:

1. **Site URL** — isi domain kanonik aplikasi: `https://vehicle-logbook-chibateam.vercel.app`
2. **Redirect URLs** — tambahkan satu per baris:

```
https://vehicle-logbook-chibateam.vercel.app/**
https://vehicle-logbook-chibateam.vercel.app/login
https://vehicle-logbook-chibateam.vercel.app/login.html
https://vehicle-logbook-iota.vercel.app/**
https://vehicle-logbook-iota.vercel.app/login
https://geartrack-bike-logbook-chibateam.vercel.app/**
https://vehicle-logbook-chibateam-*.vercel.app/**
http://localhost:4173/**
http://localhost:3000/**
```

Aplikasi mengirim `redirectTo` sebagai `${window.location.origin}/login` (lihat `js/services/auth-redirect.js`). Rute tanpa ekstensi dipakai karena `vercel.json` memakai `cleanUrls: true` dan me-rewrite `/login` ke `/login.html`; memakai `/login.html` akan menambah satu lompatan 308. Karena itu `/login` **dan** `/login.html` sama-sama didaftarkan.

Tanpa langkah ini, tautan reset password dan konfirmasi email akan selalu dialihkan ke Site URL, bukan ke halaman asal permintaan.

Verifikasi setelah disimpan: buka `https://vehicle-logbook-chibateam.vercel.app/login`, klik **Lupa kata sandi?**, kirim tautan, lalu periksa bahwa URL di email berawalan domain kanonik dan berakhir di `/login` (bukan domain GearTrack).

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
| `monthly` | Liter, biaya, jarak, km/L, dan delta km/L per bulan |
| `brands` | Efisiensi per merek BBM, diurutkan terbaik |
| `distribution` | Histogram km/L (bucket 30/35/40/45/50) + persentil p10–p90 |
| `consistency` | Koefisien variasi, simpangan baku, rentang, label volatilitas |
| `anomalies` | Segmen dengan |z| ≥ 1,5 beserta arah dan deviasi persen |
| `comparison` | Rata-rata N segmen terakhir vs N segmen sebelumnya |
| `price_trend` | Harga per liter antar pengisian: awal, akhir, min, max, perubahan % |
| `weekday` | km/L berbobot jarak per hari (Sen–Min) |
| `score` | Skor 0–100 + grade A–E dari efisiensi, konsistensi, dan tren |
| `projection` | Jarak per tangki, hari per tangki, biaya harian/bulanan/tahunan |
| `insights` | Temuan otomatis (boros, tren menurun, anomali, perbandingan periode, harga) |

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

1. Jalankan ulang `database/schema.sql` di Supabase SQL Editor. Skrip ini menambahkan kolom `vehicles.whatsapp_number`, `vehicles.telegram_chat_id`, `vehicles.oil_change_interval_months`, dan tabel `reminder_dispatch_log`.
2. Isi Environment Variables di Vercel:
   - `SUPABASE_SERVICE_ROLE_KEY` — dibutuhkan cron untuk membaca data lintas pengguna.
   - `CRON_SECRET` — Vercel Cron otomatis mengirim `Authorization: Bearer <CRON_SECRET>`.
   - `WHATSAPP_PROVIDER` — `fonnte` (default) atau `callmebot`.
   - `WHATSAPP_API_TOKEN` — token Fonnte, atau `WHATSAPP_CALLMEBOT_APIKEY` untuk CallMeBot.
   - `TELEGRAM_BOT_TOKEN` — token bot dari @BotFather untuk kanal Telegram.
   - `TELEGRAM_CHAT_ID` — chat id tujuan default bila kendaraan tidak punya `telegram_chat_id` sendiri.
   - `OIL_REMINDER_LEAD_DAYS` — default `3`.
   - `OIL_REMINDER_OVERDUE_REPEAT_DAYS` — default `3`, jarak pengingat ulang saat terlambat.
3. Isi **Nomor WhatsApp Pengingat** pada modal Tambah/Edit Kendaraan.

Kendaraan bisa punya WhatsApp, Telegram, atau keduanya. Setiap kanal diperiksa dan dicatat terpisah di `reminder_dispatch_log` (kolom `channel`), sehingga pengiriman ke satu kanal tidak memblokir kanal lain.

`vercel.json` sudah menjadwalkan cron harian `0 1 * * *` (08:00 WIB) ke `/api/oil-reminder`. Untuk memeriksa jadwal tanpa mengirim pesan:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  "https://your-app.vercel.app/api/oil-reminder?preview=1&today=2026-12-29"
```

Tombol **Kirim WhatsApp** pada kartu pengingat membuka `wa.me` dengan pesan yang sudah terisi, sehingga tetap bisa dipakai tanpa provider otomatis.

### Notifikasi browser

Tombol **Aktifkan Notifikasi** di kartu pengingat meminta izin `Notification` browser. Setelah diizinkan, dashboard menampilkan notifikasi untuk pengingat yang terlambat atau mendekati jatuh tempo, maksimal sekali per pengingat per hari (disimpan di `localStorage`).

---

## 📷 Scan Struk BBM & Nota Bengkel (OCR)

Modal **Catat Pengisian BBM** dan **Catat Servis** punya tombol scan yang membuka kamera belakang (`capture="environment"`). Alurnya:

1. Foto struk → Tesseract.js membaca teks (dimuat dari CDN saat pertama dipakai).
2. `js/utils/receipt-parser.js` mendeteksi jenis struk dan mengekstrak nominal.
3. Field modal terisi otomatis, lalu Anda memeriksa sebelum menyimpan.

| Struk | Field yang diisi |
| --- | --- |
| SPBU | total bayar, harga/liter, liter, tanggal, odometer, nama SPBU, produk BBM |
| Bengkel | total biaya, tanggal, odometer, nama bengkel, judul pekerjaan, kategori servis |

Parser memahami format Indonesia (`35.000`, `2,21`, `Rp 35.250,00`), tanggal `dd/mm/yyyy`, `yyyy-mm-dd`, dan `7 Des 2026`. Jika liter tidak tercetak, nilainya dihitung dari total dibagi harga per liter. OCR butuh koneksi internet; saat offline tombol akan memberi tahu dan pencatatan manual tetap bisa dilakukan.

---

## 📴 Mode Offline Penuh

Saat `navigator.onLine` bernilai `false` — atau penyimpanan gagal karena jaringan — catatan BBM/servis tidak hilang:

1. Payload disimpan ke antrean `localStorage` (`vehicle_logbook_offline_queue_v1`).
2. Banner kuning di dashboard menampilkan jumlah catatan yang menunggu.
3. Saat koneksi kembali (event `online`), antrean dikirim otomatis ke Supabase, lalu dashboard dimuat ulang.
4. Tombol **Sinkronkan** memaksa percobaan kirim manual. Catatan yang gagal tetap di antrean dengan `attempts` dan `lastError`.

---

## 📈 Prediksi Perawatan & TCO

Kartu **Prediksi Ganti Komponen & TCO** memakai riwayat odometer untuk menjawab "kapan komponen ini harus diganti?":

- `computeKmPerDay` menghitung rata-rata km/hari dari titik odometer 90 hari terakhir (fallback ke seluruh riwayat) beserta tingkat keyakinan.
- `predictDueDate` mengubah sisa kilometer tiap komponen menjadi tanggal perkiraan.
- `summarizeTco` menghitung biaya total per km, rata-rata bulanan, proyeksi tahunan, dan porsi BBM vs servis.

| Berkas | Fungsi |
| --- | --- |
| `js/utils/forecast.js` | Km/hari, tanggal prediksi, dan ringkasan TCO |
| `js/controllers/dashboard/renderers.js` | Kartu prediksi + tile TCO |
| `js/services/offline-queue.js` | Antrean catatan offline |
| `js/services/notification-service.js` | Notifikasi browser dan dedupe harian |
| `js/services/ocr-service.js` | Pemuat Tesseract.js dan pemanggilan OCR |
| `js/utils/receipt-parser.js` | Ekstraksi field dari teks struk |

---

## 🧭 Perjalanan A → B

Tombol **Tambah Perjalanan** (hero dashboard dan header bagian *Perjalanan*) mencatat rute dari titik A ke titik B. Isian: asal, tujuan, jarak (km), tanggal, odometer awal/akhir (opsional), dan catatan. Data masuk ke tabel `trips`; saat offline, entri masuk antrean `localStorage` dengan jenis `trip` dan disinkronkan otomatis seperti catatan BBM.

Bagian *Perjalanan* di dashboard menampilkan jumlah perjalanan, total & rata-rata jarak, rute tersering, tren biaya BBM per km per bulan, dan lima perjalanan terakhir dengan estimasi liter serta biaya.

| Berkas | Fungsi |
| --- | --- |
| `js/services/vehicle/trips.js` | CRUD tabel `trips` (list, create, update, delete) |
| `js/utils/trip-analytics.js` | `summarizeTrips`, `buildTripTrend`, `compareTripMonths`, `estimateTripFuel` |
| `js/controllers/dashboard/dialogs/trip-dialog.js` | Modal tambah perjalanan + `saveOrQueue` |
| `js/controllers/dashboard/views/trips.js` | Tile ringkasan, tren bulanan, daftar perjalanan |
| `tests/trip-analytics.test.js` | Uji matematika tren, estimasi BBM, dan arah tren |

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