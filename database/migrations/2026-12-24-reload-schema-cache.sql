-- ============================================================================
-- Muat ulang schema cache PostgREST
-- Tanggal: 2026-12-24
--
-- Jalankan file ini di Supabase Dashboard -> SQL Editor -> Run bila aplikasi
-- masih menjawab:
--   PGRST205  Could not find the table 'public.trips' in the schema cache
-- padahal tabelnya sudah ada (dibuktikan dengan:
--   SELECT to_regclass('public.trips');  -- hasil: public.trips
-- ).
--
-- Penyebabnya bukan skema yang kurang, melainkan cache PostgREST yang belum
-- diperbarui setelah tabel dibuat. NOTIFY di bawah memaksa PostgREST membaca
-- ulang skema. Tidak ada DDL di sini, jadi aman dijalankan kapan saja.
-- ============================================================================

NOTIFY pgrst, 'reload schema';

-- Verifikasi: tabel harus terdaftar di Postgres.
SELECT
  to_regclass('public.trips') AS trips_table,
  (SELECT count(*) FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'trips') AS jumlah_kolom;
