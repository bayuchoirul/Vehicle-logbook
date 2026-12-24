-- ============================================================================
-- Paksa PostgREST memuat ulang schema cache
-- Tanggal: 2026-12-24
--
-- Gejala yang ditangani:
--   PGRST205  Could not find the table 'public.trips' in the schema cache
-- padahal tabelnya ada:
--   SELECT to_regclass('public.trips');  -- hasil: public.trips
--
-- Jalankan seluruh file ini di Supabase Dashboard -> SQL Editor -> Run.
-- Tidak ada DDL di sini, jadi aman dijalankan kapan saja dan berulang kali.
-- ============================================================================

-- 1. Muat ulang konfigurasi lalu skema ---------------------------------------
-- Dua notifikasi dipisah karena PostgREST memprosesnya di channel berbeda.
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

-- 2. Pastikan privilege role PostgREST lengkap ------------------------------
-- PostgREST membangun cache sebagai `authenticator`; tabel tanpa privilege
-- untuk anon / authenticated / service_role akan hilang dari cache.
DO $$
DECLARE
  target RECORD;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('vehicles',                'SELECT, INSERT, UPDATE, DELETE'),
      ('fuel_logs',               'SELECT, INSERT, UPDATE, DELETE'),
      ('maintenance_logs',        'SELECT, INSERT, UPDATE, DELETE'),
      ('trips',                   'SELECT, INSERT, UPDATE, DELETE'),
      ('fuel_prices',             'SELECT'),
      ('vehicle_component_rules', 'SELECT'),
      ('reminder_dispatch_log',   'SELECT, INSERT')
    ) AS t(table_name, privileges)
  LOOP
    IF to_regclass('public.' || target.table_name) IS NULL THEN
      RAISE NOTICE 'Lewati %: tabel belum ada.', target.table_name;
      CONTINUE;
    END IF;

    EXECUTE format(
      'GRANT %s ON public.%I TO anon, authenticated, service_role',
      target.privileges, target.table_name
    );
  END LOOP;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Grant role PostgREST dilewati: %', SQLERRM;
END $$;

-- 3. Verifikasi --------------------------------------------------------------
-- Ketiga baris harus menunjukkan true. Bila ada yang false, cache akan tetap
-- menghilangkan tabel trips.
SELECT
  to_regclass('public.trips') IS NOT NULL AS tabel_ada,
  has_table_privilege('anon', 'public.trips', 'SELECT') AS anon_bisa_select,
  has_table_privilege('authenticated', 'public.trips', 'SELECT') AS authenticated_bisa_select,
  has_table_privilege('service_role', 'public.trips', 'SELECT') AS service_role_bisa_select;

-- ============================================================================
-- BILA PGRST205 MASIH MUNCUL SETELAH FILE INI
--
-- NOTIFY hanya sampai ke PostgREST bila dijalankan pada koneksi langsung ke
-- database. Lewat connection pooler, notifikasi bisa tidak terkirim. Dalam
-- kondisi itu, paksa PostgREST restart lewat Dashboard:
--
--   Project Settings -> API -> Exposed schemas
--   hapus lalu tambahkan kembali "public", lalu Save.
--
-- Menyimpan perubahan itu me-restart PostgREST sehingga cache dibangun ulang
-- dari awal. Setelah itu muat ulang aplikasi (hard refresh) dan tekan
-- Sinkronkan pada panel catatan tertunda.
-- ============================================================================
