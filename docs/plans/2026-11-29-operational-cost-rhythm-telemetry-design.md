# Desain Telemetri Biaya Operasional (Rp/km) & Ritme Pemakaian Kendaraan

**Tanggal:** 2026-11-29  
**Status:** Disetujui  
**Lingkup:** `js/utils/metrics.js`, `js/types.js`, `js/controllers/dashboard-controller.js`, `index.html`, serta unit test metrik (`node:test`).

## 1. Latar Belakang & Tujuan

Pada kendaraan yang jarang digunakan (seperti Honda Vario 110 eSP dengan jarak tempuh bulanan rendah), biaya operasional per kilometer (`Rp/km`) antara pengeluaran BBM dan pengeluaran servis sering kali bergeser karena adanya perawatan berbasis waktu (`default_max_months`). Desain ini menambahkan metrik biaya operasional terperinci (`Rp/km` BBM vs Servis vs Total) beserta indikator ritme pemakaian pelengkap langsung di dashboard tanpa menambah permintaan jaringan ke Supabase.

## 2. Perluasan Metrik Murni (`js/utils/metrics.js`)

Seluruh perhitungan dipusatkan di fungsi murni `summarizeVehicleTelemetry(vehicle, fuelLogs, maintenanceLogs, todayIso)` dengan parameter opsional `todayIso` (default tanggal lokal hari ini) agar pengujian unit bersifat deterministik.

### Field Output Baru

| Properti | Rumus Perhitungan | Keterangan |
| :--- | :--- | :--- |
| `maintCostPerKm` | `totalMaintenanceCost / trackedDistance` | Biaya servis per kilometer (`number \| null`) |
| `totalCostPerKm` | `totalSpend / trackedDistance` | Biaya operasional gabungan BBM + servis per km (`number \| null`) |
| `fuelSharePct` | `(totalFuelCost / totalSpend) * 100` | Proporsi pengeluaran BBM terhadap total biaya (`0–100`) |
| `maintSharePct` | `(totalMaintenanceCost / totalSpend) * 100` | Proporsi pengeluaran servis terhadap total biaya (`0–100`) |
| `avgKmPerFill` | `trackedDistance / fuelLogs.length` | Rata-rata jarak tempuh per pengisian BBM (`number \| null`) |
| `avgKmPerMonth` | `trackedDistance / Math.max(1, elapsedDays / 30)` | Rata-rata jarak tempuh bulanan sejak log pertama hingga `todayIso` (`number \| null`) |
| `daysSinceLastLog` | Selisih hari kalender log terbaru ke `todayIso` | Jumlah hari sejak aktivitas BBM/servis terakhir (`number \| null`) |

### Penanganan Edge Case

* **Jarak Tempuh Nol (`trackedDistance <= 0`)**: Seluruh metrik pembagi jarak (`fuelCostPerKm`, `maintCostPerKm`, `totalCostPerKm`, `avgKmPerFill`, `avgKmPerMonth`) mengembalikan `null` untuk mencegah `NaN` atau `Infinity`.
* **Total Pengeluaran Nol (`totalSpend <= 0`)**: `fuelSharePct` dan `maintSharePct` bernilai `0`.
* **Periode Awal Pencatatan (`elapsedDays < 30`)**: Pembagi bulan dijaga minimal `1` bulan (`Math.max(1, elapsedDays / 30)`) agar angka `avgKmPerMonth` tidak melonjak tidak realistis pada hari-hari pertama pencatatan.

## 3. Tata Letak Antarmuka & Alur Data

### Pembaruan Kartu KPI Atas

* **Kartu Odometer (`#kpi-distance`)**: Menampilkan ringkasan ritme pelengkap `~X km/bln • ~Y km/isi BBM` di samping jarak tercatat, serta badge peringatan lembut `Diam X hari` apabila `daysSinceLastLog >= 14`.
* **Kartu Pengeluaran Servis (`#kpi-maint-cost`)**: Menampilkan `maintCostPerKm` (`Rp X / km`) dan memperbarui baris total gabungan menjadi `Total Gabungan: Rp X • Rp Y / km`.

### Kartu Rincian Biaya Operasional (`Rp/km`)

* Ditempatkan pada area analitik dashboard menggunakan data lokal `summarizeVehicleTelemetry()`.
* Menampilkan *stacked progress bar* proporsi **BBM (`bg-sky-500`)** vs **Servis (`bg-amber-500`)** beserta tiga rincian angka:
  1. **BBM**: `Rp X / km` (`Y%`)
  2. **Servis**: `Rp X / km` (`Y%`)
  3. **Total Biaya Jalan**: `Rp X / km`
* Saat nilai metrik bernilai `null`, UI merender tanda `—` tanpa mengubah struktur kartu.

## 4. Rencana Pengujian (`node:test`)

Menambahkan skenario pengujian baru di suite unit test metrik untuk memverifikasi:

1. Perhitungan akurat `maintCostPerKm`, `totalCostPerKm`, `fuelSharePct`, dan `maintSharePct`.
2. Perhitungan `avgKmPerMonth` dan `daysSinceLastLog` menggunakan `todayIso` tetap untuk simulasi motor jarang dipakai.
3. Keluaran `null` yang aman ketika log masih kosong atau baru memiliki satu titik odometer (`trackedDistance === 0`).