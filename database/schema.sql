-- ============================================================================
-- Vehicle Logbook — Supabase PostgreSQL Schema (refactor 2026-12-24)
--
-- Cara pakai: tempel SELURUH file ini di Supabase Dashboard -> SQL Editor -> Run.
--
-- Prinsip yang membuat skrip ini aman dijalankan pada database kosong maupun
-- database yang sudah terisi:
--
--   1. TANPA FOREIGN KEY INLINE. Semua foreign key dipasang di bagian 2 lewat
--      satu blok DO yang memeriksa to_regclass(). Inilah yang mencegah error
--      42P01 "relation does not exist" yang sebelumnya membatalkan seluruh
--      skrip sebelum public.trips sempat dibuat.
--   2. TANPA BEGIN/COMMIT di dalam file. SQL Editor sudah membungkus eksekusi
--      dalam transaksi; BEGIN bersarang hanya memicu peringatan dan membuat
--      batas rollback tidak jelas.
--   3. DDL DI DEPAN, DATA DI BELAKANG. Tabel, index, fungsi, grant, dan policy
--      dieksekusi lebih dulu. Seed dan koreksi data dibungkus EXCEPTION handler
--      sehingga kegagalan di bagian data tidak pernah membatalkan pembuatan
--      tabel.
--   4. IDEMPOTENT. Aman dijalankan berulang kali.
--   5. DITUTUP NOTIFY pgrst. Tanpa ini PostgREST masih menjawab PGRST205
--      "Could not find the table ... in the schema cache" walau tabel sudah ada.
--
-- Setelah Run: LOGOUT lalu LOGIN ulang di aplikasi agar JWT memuat role admin.
-- ============================================================================

-- ============================================================================
-- 0. PRASYARAT — dibuat fail-soft
-- CREATE EXTENSION butuh hak superuser. Bila role Anda tidak berhak, pernyataan
-- ini akan menggagalkan SELURUH skrip dan tidak ada satu tabel pun tercipta
-- (gejala: PGRST205 "Could not find the table 'public.trips'"). Karena itu
-- dibungkus EXCEPTION handler dan diletakkan setelah public.trips dibuat.
-- ============================================================================

-- ============================================================================
-- 1. TABEL
-- Urutan: induk lebih dulu. Tidak ada REFERENCES inline di bagian ini.
-- public.trips sengaja dibuat PALING AWAL: tabel inilah yang paling sering
-- hilang, dan tidak boleh bergantung pada pernyataan lain yang bisa gagal.
-- ============================================================================

-- 1.1 trips (fitur Catat Perjalanan) ----------------------------------------
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid(),
  vehicle_id UUID NOT NULL,
  started_at DATE NOT NULL DEFAULT CURRENT_DATE,
  origin TEXT NOT NULL CHECK (char_length(trim(origin)) > 0),
  destination TEXT NOT NULL CHECK (char_length(trim(destination)) > 0),
  distance_km NUMERIC(10, 1) NOT NULL CHECK (distance_km > 0),
  odometer_start NUMERIC(10, 1) NULL CHECK (odometer_start IS NULL OR odometer_start >= 0),
  odometer_end NUMERIC(10, 1) NULL CHECK (odometer_end IS NULL OR odometer_end >= 0),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS vehicle_id UUID;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS started_at DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS origin TEXT;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS destination TEXT;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS distance_km NUMERIC(10, 1) DEFAULT 0;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS odometer_start NUMERIC(10, 1);
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS odometer_end NUMERIC(10, 1);
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.trips ALTER COLUMN user_id SET DEFAULT auth.uid();

-- Muat ulang cache PostgREST segera setelah trips ada, supaya tabel ini terlihat
-- API bahkan bila pernyataan di bawahnya gagal.
NOTIFY pgrst, 'reload schema';

-- 0.1 Ekstensi pgcrypto (fail-soft) -----------------------------------------
-- Dibuat setelah public.trips supaya kegagalan hak akses di sini tidak pernah
-- membatalkan pembuatan tabel perjalanan.
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS "pgcrypto";
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Ekstensi pgcrypto dilewati (%): gen_random_uuid() mungkin sudah tersedia bawaan.', SQLERRM;
END $$;

-- 1.2 vehicles ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) > 0),
  plate_number TEXT DEFAULT '',
  brand_model TEXT DEFAULT '',
  vehicle_type TEXT NOT NULL DEFAULT 'matic' CHECK (vehicle_type IN ('matic', 'bebek')),
  fuel_type TEXT NOT NULL DEFAULT 'Pertamax',
  tank_capacity_liters NUMERIC(6, 2) NOT NULL DEFAULT 3.70 CHECK (tank_capacity_liters > 0),
  initial_odometer_km NUMERIC(10, 1) NOT NULL DEFAULT 0 CHECK (initial_odometer_km >= 0),
  current_odometer_km NUMERIC(10, 1) NOT NULL DEFAULT 0 CHECK (current_odometer_km >= 0),
  tax_due_date DATE NULL,
  plate_due_date DATE NULL,
  whatsapp_number TEXT DEFAULT '',
  telegram_chat_id TEXT DEFAULT '',
  oil_change_interval_months INTEGER NOT NULL DEFAULT 1 CHECK (oil_change_interval_months > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS plate_number TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS brand_model TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS vehicle_type TEXT NOT NULL DEFAULT 'matic';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS fuel_type TEXT DEFAULT 'Pertamax';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS tank_capacity_liters NUMERIC(6, 2) DEFAULT 3.70;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS initial_odometer_km NUMERIC(10, 1) DEFAULT 0;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS current_odometer_km NUMERIC(10, 1) DEFAULT 0;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS tax_due_date DATE NULL;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS plate_due_date DATE NULL;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS whatsapp_number TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS oil_change_interval_months INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.vehicles ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 1.3 fuel_logs --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fuel_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid(),
  vehicle_id UUID NOT NULL,
  logged_at DATE NOT NULL DEFAULT CURRENT_DATE,
  odometer_km NUMERIC(10, 1) NOT NULL CHECK (odometer_km >= 0),
  liters NUMERIC(8, 3) NOT NULL CHECK (liters > 0),
  price_per_liter NUMERIC(10, 2) NOT NULL CHECK (price_per_liter >= 0),
  total_cost NUMERIC(12, 2) NOT NULL CHECK (total_cost >= 0),
  fuel_brand TEXT NOT NULL DEFAULT 'Pertamax',
  station_name TEXT DEFAULT '',
  is_full_tank BOOLEAN NOT NULL DEFAULT true,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS vehicle_id UUID;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS logged_at DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS odometer_km NUMERIC(10, 1);
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS liters NUMERIC(8, 3);
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS price_per_liter NUMERIC(10, 2);
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12, 2);
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS fuel_brand TEXT DEFAULT 'Pertamax';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS station_name TEXT DEFAULT '';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS is_full_tank BOOLEAN DEFAULT true;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.fuel_logs ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 1.4 maintenance_logs -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid(),
  vehicle_id UUID NOT NULL,
  logged_at DATE NOT NULL DEFAULT CURRENT_DATE,
  odometer_km NUMERIC(10, 1) NOT NULL CHECK (odometer_km >= 0),
  category TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL DEFAULT '',
  workshop_name TEXT DEFAULT '',
  total_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  next_due_km NUMERIC(10, 1) NULL,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS vehicle_id UUID;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS logged_at DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS odometer_km NUMERIC(10, 1);
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'other';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS workshop_name TEXT DEFAULT '';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12, 2) DEFAULT 0;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS next_due_km NUMERIC(10, 1);
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.maintenance_logs ALTER COLUMN user_id SET DEFAULT auth.uid();

-- 1.5 vehicle_component_rules ------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicle_component_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_type TEXT NOT NULL DEFAULT 'all' CHECK (vehicle_type IN ('all', 'matic', 'bebek')),
  category_name TEXT NOT NULL,
  badge_label TEXT NOT NULL DEFAULT 'GENERAL',
  description TEXT DEFAULT '',
  default_max_km NUMERIC(10, 2) NOT NULL DEFAULT 10000,
  default_max_months INTEGER NOT NULL DEFAULT 12,
  warn_threshold_pct INTEGER NOT NULL DEFAULT 75,
  crit_threshold_pct INTEGER NOT NULL DEFAULT 90,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS vehicle_type TEXT NOT NULL DEFAULT 'all';
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS category_name TEXT;
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS badge_label TEXT DEFAULT 'GENERAL';
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS default_max_km NUMERIC(10, 2) DEFAULT 10000;
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS default_max_months INTEGER DEFAULT 12;
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS warn_threshold_pct INTEGER DEFAULT 75;
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS crit_threshold_pct INTEGER DEFAULT 90;
ALTER TABLE public.vehicle_component_rules ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- 1.6 fuel_prices ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fuel_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand TEXT NOT NULL CHECK (char_length(trim(brand)) > 0),
  product_name TEXT NOT NULL UNIQUE CHECK (char_length(trim(product_name)) > 0),
  spec_label TEXT NOT NULL DEFAULT '',
  ron INTEGER NULL,
  price_per_liter NUMERIC(10, 2) NOT NULL CHECK (price_per_liter > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS brand TEXT;
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS product_name TEXT;
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS spec_label TEXT NOT NULL DEFAULT '';
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS ron INTEGER NULL;
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS price_per_liter NUMERIC(10, 2);
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 100;
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.fuel_prices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 1.7 reminder_dispatch_log --------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reminder_dispatch_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL,
  reminder_kind TEXT NOT NULL DEFAULT 'oil_change',
  due_date DATE NOT NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'failed', 'skipped')),
  stage TEXT NOT NULL DEFAULT 'h3',
  provider TEXT DEFAULT '',
  message TEXT DEFAULT '',
  error TEXT DEFAULT '',
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.reminder_dispatch_log ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'h3';

-- Database lama memakai UNIQUE tanpa kolom stage, yang akan memblokir tahap
-- berikutnya untuk tanggal jatuh tempo yang sama.
ALTER TABLE public.reminder_dispatch_log
  DROP CONSTRAINT IF EXISTS reminder_dispatch_log_vehicle_id_reminder_kind_due_date_channel_key;

-- ============================================================================
-- 2. FOREIGN KEY KONDISIONAL
-- Satu-satunya tempat foreign key dideklarasikan. Setiap pasangan hanya dipasang
-- bila tabel induknya benar-benar ada, sehingga skrip tidak pernah gagal 42P01.
-- ============================================================================

DO $$
DECLARE
  pair RECORD;
BEGIN
  FOR pair IN
    SELECT * FROM (VALUES
      ('fuel_logs',             'fuel_logs_vehicle_id_fkey',             'vehicle_id', 'public.vehicles'),
      ('maintenance_logs',      'maintenance_logs_vehicle_id_fkey',      'vehicle_id', 'public.vehicles'),
      ('trips',                 'trips_vehicle_id_fkey',                 'vehicle_id', 'public.vehicles'),
      ('reminder_dispatch_log', 'reminder_dispatch_log_vehicle_id_fkey', 'vehicle_id', 'public.vehicles'),
      ('vehicles',              'vehicles_user_id_fkey',                 'user_id',    'auth.users'),
      ('fuel_logs',             'fuel_logs_user_id_fkey',                'user_id',    'auth.users'),
      ('maintenance_logs',      'maintenance_logs_user_id_fkey',         'user_id',    'auth.users'),
      ('trips',                 'trips_user_id_fkey',                    'user_id',    'auth.users')
    ) AS t(child_table, constraint_name, column_name, parent_table)
  LOOP
    IF to_regclass(pair.parent_table) IS NULL THEN
      RAISE NOTICE 'Lewati FK %: tabel % belum ada.', pair.constraint_name, pair.parent_table;
      CONTINUE;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = pair.constraint_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s(id) ON DELETE CASCADE',
        pair.child_table, pair.constraint_name, pair.column_name, pair.parent_table
      );
    END IF;
  END LOOP;
END $$;

-- Constraint unik reminder_dispatch_log (idempotent, terpisah dari FK).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reminder_dispatch_log_vehicle_kind_due_stage_channel_key'
  ) THEN
    ALTER TABLE public.reminder_dispatch_log
      ADD CONSTRAINT reminder_dispatch_log_vehicle_kind_due_stage_channel_key
      UNIQUE (vehicle_id, reminder_kind, due_date, stage, channel);
  END IF;
END $$;

-- ============================================================================
-- 3. INDEX
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON public.vehicles(user_id);

CREATE INDEX IF NOT EXISTS idx_fuel_logs_vehicle_date
  ON public.fuel_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_user_id ON public.fuel_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_maintenance_logs_vehicle_date
  ON public.maintenance_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_maintenance_logs_user_id ON public.maintenance_logs(user_id);

CREATE INDEX IF NOT EXISTS idx_trips_vehicle_date ON public.trips(vehicle_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_trips_user_id ON public.trips(user_id);

CREATE INDEX IF NOT EXISTS idx_fuel_prices_active_sort
  ON public.fuel_prices(is_active, sort_order ASC, brand ASC);

CREATE INDEX IF NOT EXISTS idx_reminder_dispatch_due
  ON public.reminder_dispatch_log(reminder_kind, due_date DESC);

-- ============================================================================
-- 4. FUNGSI & TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER trg_vehicles_updated_at
BEFORE UPDATE ON public.vehicles
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_fuel_prices_updated_at ON public.fuel_prices;
CREATE TRIGGER trg_fuel_prices_updated_at
BEFORE UPDATE ON public.fuel_prices
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.sync_vehicle_odometer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.vehicles
  SET current_odometer_km = GREATEST(COALESCE(current_odometer_km, 0), NEW.odometer_km),
      updated_at = now()
  WHERE id = NEW.vehicle_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fuel_logs_sync_odometer ON public.fuel_logs;
CREATE TRIGGER trg_fuel_logs_sync_odometer
AFTER INSERT OR UPDATE OF odometer_km ON public.fuel_logs
FOR EACH ROW
EXECUTE FUNCTION public.sync_vehicle_odometer();

DROP TRIGGER IF EXISTS trg_maintenance_logs_sync_odometer ON public.maintenance_logs;
CREATE TRIGGER trg_maintenance_logs_sync_odometer
AFTER INSERT OR UPDATE OF odometer_km ON public.maintenance_logs
FOR EACH ROW
EXECUTE FUNCTION public.sync_vehicle_odometer();

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- ============================================================================
-- 5. HAK AKSES
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fuel_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;
GRANT SELECT ON public.fuel_prices TO authenticated;
GRANT SELECT ON public.vehicle_component_rules TO authenticated;
GRANT SELECT, INSERT ON public.reminder_dispatch_log TO authenticated;

-- 5.1 Hak akses untuk role PostgREST ----------------------------------------
-- PostgREST membangun schema cache sebagai role `authenticator`, yang hanya
-- "melihat" tabel bila salah satu dari anon / authenticated / service_role punya
-- privilege di atasnya. Tabel yang tidak terlihat akan hilang dari cache dan
-- API menjawab PGRST205 "Could not find the table ... in the schema cache"
-- walaupun tabelnya ada di Postgres. Karena itu ketiga role diberi akses.
DO $$
DECLARE
  target RECORD;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('vehicles',                 'SELECT, INSERT, UPDATE, DELETE'),
      ('fuel_logs',                'SELECT, INSERT, UPDATE, DELETE'),
      ('maintenance_logs',         'SELECT, INSERT, UPDATE, DELETE'),
      ('trips',                    'SELECT, INSERT, UPDATE, DELETE'),
      ('fuel_prices',              'SELECT'),
      ('vehicle_component_rules',  'SELECT'),
      ('reminder_dispatch_log',    'SELECT, INSERT')
    ) AS t(table_name, privileges)
  LOOP
    IF to_regclass('public.' || target.table_name) IS NULL THEN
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

-- 5.2 Privilege bawaan untuk tabel yang dibuat kemudian ---------------------
DO $$
BEGIN
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO anon, authenticated, service_role;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Default privileges dilewati: %', SQLERRM;
END $$;

-- ============================================================================
-- 6. ROW LEVEL SECURITY & POLICY
-- ============================================================================

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_component_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_dispatch_log ENABLE ROW LEVEL SECURITY;

-- vehicles
DROP POLICY IF EXISTS "vehicles_select_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_insert_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_delete_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_owner_all" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_select_policy" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_admin_write_policy" ON public.vehicles;

CREATE POLICY "vehicles_select_policy" ON public.vehicles
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "vehicles_admin_write_policy" ON public.vehicles
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- fuel_logs
DROP POLICY IF EXISTS "fuel_logs_select_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_insert_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_update_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_delete_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_owner_all" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_select_policy" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_admin_write_policy" ON public.fuel_logs;

CREATE POLICY "fuel_logs_select_policy" ON public.fuel_logs
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "fuel_logs_admin_write_policy" ON public.fuel_logs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- maintenance_logs
DROP POLICY IF EXISTS "maintenance_logs_select_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_insert_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_update_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_delete_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_owner_all" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_select_policy" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_admin_write_policy" ON public.maintenance_logs;

CREATE POLICY "maintenance_logs_select_policy" ON public.maintenance_logs
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "maintenance_logs_admin_write_policy" ON public.maintenance_logs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- trips
DROP POLICY IF EXISTS "trips_select_own" ON public.trips;
DROP POLICY IF EXISTS "trips_insert_own" ON public.trips;
DROP POLICY IF EXISTS "trips_update_own" ON public.trips;
DROP POLICY IF EXISTS "trips_delete_own" ON public.trips;
DROP POLICY IF EXISTS "trips_select_policy" ON public.trips;
DROP POLICY IF EXISTS "trips_admin_write_policy" ON public.trips;

CREATE POLICY "trips_select_policy" ON public.trips
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "trips_admin_write_policy" ON public.trips
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6.1 Policy tulis milik pemilik baris (semua tabel data)
-- ----------------------------------------------------------------------------
-- Satu blok untuk semua tabel, bukan 12 CREATE POLICY berulang. Setiap policy
-- di-DROP lebih dulu lalu dibuat ulang, sehingga blok ini idempoten dan tidak
-- pernah gagal dengan 42710 "policy already exists".
--
-- Kenapa penting: sebelumnya policy tulis ditulis manual per tabel, dan
-- public.trips sempat tertinggal tanpa policy INSERT sehingga setiap simpan
-- perjalanan ditolak 403 42501 "new row violates row-level security policy".
-- Dengan loop ini, keempat tabel selalu mendapat policy yang sama.
--
-- Policy Postgres bersifat permissive (digabung OR), jadi policy admin di atas
-- tetap berlaku dan admin masih bisa mengelola data lintas pengguna.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['vehicles', 'fuel_logs', 'maintenance_logs', 'trips']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated '
      'WITH CHECK (user_id = auth.uid())',
      tbl || '_insert_own', tbl
    );

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated '
      'USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())',
      tbl || '_update_own', tbl
    );

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated '
      'USING (user_id = auth.uid())',
      tbl || '_delete_own', tbl
    );
  END LOOP;
END $$;

-- fuel_prices (baca saja)
DROP POLICY IF EXISTS "fuel_prices_select_authenticated" ON public.fuel_prices;
DROP POLICY IF EXISTS "Authenticated users can read fuel_prices" ON public.fuel_prices;

CREATE POLICY "fuel_prices_select_authenticated" ON public.fuel_prices
  FOR SELECT TO authenticated USING (true);

-- vehicle_component_rules (baca saja)
DROP POLICY IF EXISTS "Authenticated users can read vehicle_component_rules" ON public.vehicle_component_rules;

CREATE POLICY "Authenticated users can read vehicle_component_rules"
  ON public.vehicle_component_rules
  FOR SELECT TO authenticated
  USING (true);

-- ============================================================================
-- 7. SEED & MASTER DATA
-- Setiap blok dibungkus EXCEPTION handler: kegagalan di sini hanya memunculkan
-- NOTICE dan tidak pernah membatalkan tabel yang sudah dibuat di bagian 1-6.
-- ============================================================================

-- 7.1 Seed awal aturan komponen ---------------------------------------------
DO $$
BEGIN
  INSERT INTO public.vehicle_component_rules (
    category_name,
    badge_label,
    description,
    default_max_km,
    default_max_months,
    warn_threshold_pct,
    crit_threshold_pct
  )
  SELECT
    v.category_name,
    v.badge_label,
    v.description,
    v.default_max_km,
    v.default_max_months,
    v.warn_threshold_pct,
    v.crit_threshold_pct
  FROM (
    VALUES
      -- FUEL_SYSTEM & ENGINE & COOLING
      ('Servis Throttle Body & Injektor', 'FUEL_SYSTEM', 'Pembersihan ruang bakar, throttle body, dan kalibrasi PGM-FI', 10000.00, 10, 75, 90),
      ('Filter Bensin (Fuel Pump Strainer)', 'FUEL_SYSTEM', 'Saringan pompa bahan bakar di dalam tangki', 20000.00, 24, 75, 90),
      ('Setel Klep & Cek Kompresi (Valve Clearance)', 'ENGINE', 'Penyetelan celah katup intake & exhaust mesin', 12000.00, 12, 75, 90),
      ('Filter Oli Mesin / Strainer Screen', 'ENGINE', 'Pembersihan kasa saringan oli bawah / penggantian filter oli', 10000.00, 12, 80, 95),
      ('Air Radiator (Engine Coolant)', 'COOLING', 'Kuras & ganti cairan pendingin radiator (motor berpendingin cairan)', 12000.00, 12, 80, 95),

      -- CVT & DRIVETRAIN
      ('Kampas Ganda CVT (Clutch Weight)', 'CVT', 'Sepatu kopling sentrifugal otomatis CVT', 24000.00, 24, 75, 90),
      ('Mangkok Ganda CVT (Clutch Housing)', 'CVT', 'Rumah kopling sentrifugal & pembersihan debu CVT', 32000.00, 36, 80, 95),
      ('Piece Slide & Per CVT / Per Sentri', 'CVT', 'Slider rumah roller, per torsi CVT, dan per kampas ganda', 16000.00, 16, 75, 90),
      ('Pulley Depan & Kipas Rumah Roller', 'CVT', 'Face drive & movable drive face CVT yang mulai terkikis', 36000.00, 36, 80, 95),
      ('Rantai & Gir Set (Chain & Sprocket)', 'DRIVETRAIN', 'Rantai roda, gir depan, dan gir belakang (motor non-matic)', 20000.00, 18, 75, 90),

      -- BRAKES
      ('Minyak Rem (Brake Fluid DOT 3/4)', 'BRAKES', 'Kuras & ganti cairan hidrolik rem cakram depan', 16000.00, 18, 75, 90),
      ('Piringan Cakram Depan (Brake Disc Rotor)', 'BRAKES', 'Ketebalan piringan cakram rem depan', 40000.00, 48, 80, 95),
      ('Seal Master & Kaliper Rem', 'BRAKES', 'Karet piston kaliper & master rem hidrolik', 30000.00, 36, 80, 95),

      -- TIRES
      ('Ban Depan (Front Tire)', 'TIRES', 'Ban tubeless roda depan (keausan TWI & usia karet)', 18000.00, 24, 75, 90),
      ('Ban Belakang (Rear Tire)', 'TIRES', 'Ban tubeless roda belakang (beban penggerak utama)', 12000.00, 18, 75, 90),
      ('Pentil & Cairan Anti-Bocor Tubeless', 'TIRES', 'Karet pentil tubeless & cairan sealant ban', 12000.00, 12, 80, 95),

      -- ELECTRICAL & IGNITION
      ('Aki Kering (MF Battery 12V)', 'ELECTRICAL', 'Baterai utama 12V sistem kelistrikan & starter ACG', 20000.00, 24, 75, 90),
      ('Kiprok / Regulator Rectifier', 'ELECTRICAL', 'Pengatur tegangan pengisian aki & kelistrikan', 45000.00, 48, 80, 95),
      ('Lampu Utama & Bohlam Sein/Rem', 'ELECTRICAL', 'Lampu depan LED/halogen, lampu rem belakang, dan sein', 25000.00, 24, 80, 95),
      ('Cangklong & Kabel Busi (Ignition Coil Cap)', 'IGNITION', 'Penutup busi tahan air & kabel tegangan tinggi', 24000.00, 24, 75, 90),

      -- SUSPENSION & STEERING
      ('Oli & Seal Shockbreaker Depan', 'SUSPENSION', 'Penggantian oli garpu depan & karet sil debu/oli', 16000.00, 18, 75, 90),
      ('Shockbreaker Belakang (Rear Shock)', 'SUSPENSION', 'Peredam kejut suspensi belakang & karet bushing', 30000.00, 36, 80, 95),
      ('Komstir (Steering Stem Bearing)', 'STEERING', 'Bola baja & mangkok dudukan segitiga kemudi', 24000.00, 24, 75, 90),
      ('Bearing Roda Depan & Belakang', 'STEERING', 'Laher as roda depan dan belakang', 24000.00, 24, 80, 95),

      -- BODY_CABLE
      ('Kabel Gas (Throttle Cable)', 'BODY_CABLE', 'Kawat seling gas & pelumasan selongsong', 24000.00, 24, 75, 90),
      ('Kabel Rem Belakang & Tuas CBS', 'BODY_CABLE', 'Kabel rem tromol belakang & mekanisme Combi Brake', 24000.00, 24, 75, 90)
  ) AS v(
    category_name,
    badge_label,
    description,
    default_max_km,
    default_max_months,
    warn_threshold_pct,
    crit_threshold_pct
  )
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.vehicle_component_rules existing
    WHERE LOWER(existing.category_name) = LOWER(v.category_name)
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Seed aturan komponen dilewati: %', SQLERRM;
END $$;

-- 7.2 Klasifikasi tipe motor (matic / bebek) --------------------------------
DO $$
BEGIN
  UPDATE public.vehicle_component_rules
  SET vehicle_type = 'matic'
  WHERE badge_label = 'CVT'
     OR category_name ILIKE '%CVT%'
     OR category_name ILIKE '%Gardan%'
     OR category_name ILIKE '%Roller%'
     OR category_name ILIKE '%V-Belt%';

  UPDATE public.vehicle_component_rules
  SET vehicle_type = 'bebek'
  WHERE category_name ILIKE '%Rantai%'
     OR category_name ILIKE '%Gir Set%'
     OR category_name ILIKE '%Sprocket%';

  UPDATE public.vehicles
  SET vehicle_type = 'bebek'
  WHERE LOWER(COALESCE(name, '') || ' ' || COALESCE(brand_model, '')) ~
    '(supra|revo|blade|kharisma|karisma|kirana|astrea|grand|legenda|sonic|gtr|jupiter|vega|\bmx\b|force|f1zr|fiz|crypton|smash|shogun|satria|arashi|axelo|bebek|\bcub\b)';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Klasifikasi tipe motor dilewati: %', SQLERRM;
END $$;

-- 7.3 Aturan komponen spesifik (matic, bebek, umum) -------------------------
DO $$
BEGIN
  INSERT INTO public.vehicle_component_rules (vehicle_type, category_name, badge_label, description, default_max_km)
  SELECT v.vehicle_type, v.category_name, v.badge_label, v.description, v.interval_val
  FROM (
    VALUES
      -- KHUSUS MATIC
      ('matic', 'Bearing Bak CVT (CVT Case Bearing)', 'CVT', 'Laher penopang as pulley belakang pada cover bak CVT agar tidak berdengung', 24000),
      ('matic', 'Seal Kruk As & Seal Pulley CVT', 'CVT', 'Karet seal penahan rembesan oli mesin & gemuk CVT di area rumah roller/pulley', 24000),
      ('matic', 'Pembersihan & Gemuk (Grease) CVT', 'CVT', 'Pembersihan debu kampas ganda & pelumasan gemuk khusus high-temp sliding sheave', 8000),

      -- KHUSUS BEBEK
      ('bebek', 'Karet Tromol (Rear Hub Damper)', 'DRIVETRAIN', 'Karet peredam hentakan pada nap gir roda belakang agar tarikan tidak menyentak', 12000),
      ('bebek', 'Kampas Kopling & Mangkok Ganda Bebek', 'CLUTCH', 'Pelat kopling gesek & sepatu kopling sentrifugal otomatis motor bebek', 24000),
      ('bebek', 'Setel & Lumasi Rantai Roda', 'DRIVETRAIN', 'Penyetelan kekencangan rantai roda dan pelumasan chain lube rutin', 1000),
      ('bebek', 'Seal Persneling & Seal Gir Depan', 'ENGINE', 'Karet seal as operan gigi dan as gir depan pencegah kebocoran oli mesin', 20000),
      ('bebek', 'Per & Tuas Kick Starter / Pedal Gigi', 'DRIVETRAIN', 'Pegas pengembali pedal persneling dan engkol selah manual', 24000),

      -- UMUM (Matic & Bebek)
      ('all', 'Kabel Speedometer / Sensor Kecepatan', 'ELECTRICAL', 'Kabel sling speedometer mekanis atau sensor kecepatan roda (VSS)', 20000),
      ('all', 'Karet & Boshing Mounting Mesin / Swing Arm', 'SUSPENSION', 'Bantalan karet peredam getaran dudukan mesin (engine mounting) dan lengan ayun', 24000),
      ('all', 'Kabel Choke / Sensor ISC / IACV', 'FUEL_SYSTEM', 'Katup pengatur langsam (idle speed control) injeksi atau kabel choke karburator', 16000),
      ('all', 'Klakson, Relay & Sekring Utama', 'ELECTRICAL', 'Pemeriksaan sistem kelistrikan klakson, relay starter, dan box sekring', 16000)
  ) AS v(vehicle_type, category_name, badge_label, description, interval_val)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.vehicle_component_rules existing
    WHERE LOWER(existing.category_name) = LOWER(v.category_name)
      AND existing.vehicle_type = v.vehicle_type
  );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Seed aturan komponen spesifik dilewati: %', SQLERRM;
END $$;

-- 7.4 Seed & perbarui harga BBM (17 produk) ---------------------------------
DO $$
BEGIN
  INSERT INTO public.fuel_prices (brand, product_name, spec_label, ron, price_per_liter, sort_order, is_active)
  VALUES
    ('Pertamina', 'Pertalite', 'RON 90', 90, 10000.00, 10, true),
    ('Pertamina', 'Pertamax', 'RON 92', 92, 15950.00, 20, true),
    ('Pertamina', 'Pertamax Green 95', 'RON 95', 95, 19150.00, 30, true),
    ('Pertamina', 'Pertamax Turbo', 'RON 98', 98, 19600.00, 40, true),
    ('Pertamina', 'Bio Solar', 'CN 48', NULL, 6800.00, 50, true),
    ('Pertamina', 'Dexlite', 'CN 51', NULL, 23700.00, 60, true),
    ('Pertamina', 'Pertamina Dex', 'CN 53', NULL, 25200.00, 70, true),
    ('Shell', 'Shell Super', 'RON 92', 92, 12290.00, 80, false),
    ('Shell', 'Shell V-Power', 'RON 95', 95, 13340.00, 90, false),
    ('Shell', 'Shell V-Power Nitro+', 'RON 98', 98, 19600.00, 100, true),
    ('Shell', 'Shell V-Power Diesel', 'CN 51', NULL, 25420.00, 110, true),
    ('BP', 'BP 92', 'RON 92', 92, 16130.00, 120, true),
    ('BP', 'BP Ultimate', 'RON 95', 95, 19330.00, 130, true),
    ('BP', 'BP Ultimate Diesel', 'CN 51', NULL, 25420.00, 140, true),
    ('Vivo', 'Revvo 90', 'RON 90', 90, 11900.00, 150, false),
    ('Vivo', 'Revvo 92', 'RON 92', 92, 16130.00, 160, true),
    ('Vivo', 'Revvo 95', 'RON 95', 95, 19330.00, 170, true)
  ON CONFLICT (product_name) DO UPDATE
  SET
    brand = EXCLUDED.brand,
    spec_label = EXCLUDED.spec_label,
    ron = EXCLUDED.ron,
    price_per_liter = EXCLUDED.price_per_liter,
    sort_order = EXCLUDED.sort_order,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Seed harga BBM dilewati: %', SQLERRM;
END $$;

-- ============================================================================
-- 8. ROLE ADMIN
-- ============================================================================

DO $$
BEGIN
  UPDATE auth.users
  SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
  WHERE email = 'bayu.choirulimam@gmail.com';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Penetapan role admin dilewati: %', SQLERRM;
END $$;

-- ============================================================================
-- 9. KOREKSI DATA ODOMETER & LOG PAJAK (opsional, spesifik satu kendaraan)
-- Dijalankan paling akhir dan fail-soft: bila kendaraannya tidak ada, blok ini
-- hanya menjadi no-op.
-- ============================================================================

DO $$
BEGIN
  UPDATE public.vehicles
  SET initial_odometer_km = 52840
  WHERE id = '60451307-366d-40d5-9ce0-5f003e429893';

  UPDATE public.maintenance_logs
  SET odometer_km = 53013
  WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
    AND odometer_km > 100000;

  UPDATE public.fuel_logs
  SET odometer_km = 53013
  WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
    AND odometer_km > 100000;

  INSERT INTO public.maintenance_logs (
    vehicle_id,
    user_id,
    logged_at,
    odometer_km,
    category,
    title,
    workshop_name,
    total_cost,
    notes
  )
  SELECT
    id,
    user_id,
    '2026-03-04',
    53013,
    'other',
    'Pembayaran Pajak Tahunan (STNK)',
    'Samsat / SIGNAL',
    0,
    'Pajak STNK periode 2026–2027 lunas'
  FROM public.vehicles
  WHERE id = '60451307-366d-40d5-9ce0-5f003e429893'
    AND NOT EXISTS (
      SELECT 1 FROM public.maintenance_logs m
      WHERE m.vehicle_id = vehicles.id
        AND m.title ILIKE '%Pajak%'
    );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Koreksi data odometer dilewati: %', SQLERRM;
END $$;

-- ============================================================================
-- 10. MUAT ULANG KONFIGURASI & SCHEMA CACHE POSTGREST
-- Dua notifikasi dipisah karena PostgREST memprosesnya di channel berbeda.
-- Tanpa ini PostgREST masih menjawab PGRST205 walau tabel sudah dibuat.
-- ============================================================================

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- 11. VERIFIKASI
-- Hasil query ini yang menentukan apakah public.trips benar-benar ada.
-- ============================================================================

SELECT
  t.table_name,
  (SELECT count(*) FROM information_schema.columns c
   WHERE c.table_schema = 'public' AND c.table_name = t.table_name) AS jumlah_kolom,
  has_table_privilege('anon', 'public.' || t.table_name, 'SELECT') AS anon_select,
  has_table_privilege('authenticated', 'public.' || t.table_name, 'SELECT') AS auth_select,
  has_table_privilege('service_role', 'public.' || t.table_name, 'SELECT') AS service_select
FROM information_schema.tables t
WHERE t.table_schema = 'public'
  AND t.table_name IN (
    'vehicles', 'fuel_logs', 'maintenance_logs', 'trips',
    'vehicle_component_rules', 'fuel_prices', 'reminder_dispatch_log'
  )
ORDER BY t.table_name;

-- 11.1 Gagal keras bila trips tetap tidak ada -------------------------------
-- Tanpa blok ini, skrip bisa "sukses" dengan pesan NOTICE saja sementara
-- public.trips tidak pernah tercipta, dan aplikasi terus menjawab PGRST205.
DO $$
BEGIN
  IF to_regclass('public.trips') IS NULL THEN
    RAISE EXCEPTION
      'public.trips tidak ada setelah skrip dijalankan. Periksa pesan error di atas; jalankan ulang file ini di proyek Supabase yang sama dengan aplikasi.';
  END IF;

  RAISE NOTICE 'Verifikasi OK: public.trips ada dengan % kolom.',
    (SELECT count(*) FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'trips');
END $$;

-- 11.2 Gagal keras bila role PostgREST tidak punya privilege ----------------
-- Tanpa privilege, PostgREST menghilangkan tabel dari schema cache dan API
-- tetap menjawab PGRST205 meski tabelnya ada.
DO $$
DECLARE
  missing TEXT;
BEGIN
  SELECT string_agg(role_name, ', ')
  INTO missing
  FROM (VALUES ('anon'), ('authenticated'), ('service_role')) AS r(role_name)
  WHERE NOT has_table_privilege(role_name, 'public.trips', 'SELECT');

  IF missing IS NOT NULL THEN
    RAISE EXCEPTION
      'Role berikut tidak punya SELECT pada public.trips: %. PostgREST akan menghilangkan tabel ini dari schema cache.',
      missing;
  END IF;

  RAISE NOTICE 'Verifikasi OK: anon, authenticated, service_role dapat membaca public.trips.';
END $$;

-- 11.3 Muat ulang konfigurasi & cache sekali lagi setelah verifikasi -------
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- CATATAN BILA PGRST205 MASIH MUNCUL SETELAH FILE INI:
-- NOTIFY hanya sampai ke PostgREST lewat koneksi langsung ke Postgres (bukan
-- pooler). Bila perlu paksa restart cache lewat Dashboard Supabase:
--   Project Settings -> API -> Exposed schemas
--   hapus lalu tambahkan kembali "public", lalu Save.
-- ============================================================================
