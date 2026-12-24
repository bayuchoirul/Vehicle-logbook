-- ============================================================================
-- BOOTSTRAP LENGKAP — Vehicle Logbook
-- Tanggal: 2026-12-24
--
-- Jalankan SELURUH file ini di Supabase Dashboard -> SQL Editor -> Run.
-- Satu file ini cukup: membuat semua tabel yang dipakai aplikasi, termasuk
-- public.trips untuk fitur "Catat Perjalanan".
--
-- Sifat skrip:
--   * Idempotent  — aman dijalankan berulang kali.
--   * Mandiri     — tidak bergantung pada tabel lain. Semua foreign key dipasang
--                   secara kondisional lewat to_regclass(), sehingga skrip tidak
--                   pernah gagal dengan 42P01 "relation does not exist" pada
--                   database kosong maupun database yang sudah terisi.
--   * Menutup     — diakhiri NOTIFY pgrst agar schema cache PostgREST langsung
--                   diperbarui, sehingga error PGRST205 tidak berulang.
--
-- Setelah Run: LOGOUT lalu LOGIN ulang di aplikasi agar JWT memuat role admin.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABEL (urutan: induk lebih dulu, tanpa foreign key inline)
-- ============================================================================

-- 1.1 vehicles ---------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON public.vehicles(user_id);

-- 1.2 fuel_logs --------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_fuel_logs_vehicle_date
  ON public.fuel_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_user_id ON public.fuel_logs(user_id);

-- 1.3 maintenance_logs -------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_maintenance_logs_vehicle_date
  ON public.maintenance_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_maintenance_logs_user_id ON public.maintenance_logs(user_id);

-- 1.4 trips (fitur Catat Perjalanan) ----------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_trips_vehicle_date ON public.trips(vehicle_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_trips_user_id ON public.trips(user_id);

-- 1.5 fuel_prices ------------------------------------------------------------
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

CREATE INDEX IF NOT EXISTS idx_fuel_prices_active_sort
  ON public.fuel_prices(is_active, sort_order ASC, brand ASC);

-- 1.6 vehicle_component_rules ------------------------------------------------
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
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, reminder_kind, due_date, stage, channel)
);

-- ============================================================================
-- 2. FOREIGN KEY KONDISIONAL
-- Hanya dipasang bila tabel rujukannya benar-benar ada. Inilah bagian yang
-- membuat skrip aman pada database kosong (penyebab 42P01 sebelumnya).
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

-- ============================================================================
-- 3. FUNGSI & TRIGGER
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
-- 4. HAK AKSES
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fuel_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;
GRANT SELECT ON public.fuel_prices TO authenticated;
GRANT SELECT ON public.vehicle_component_rules TO authenticated;
GRANT SELECT, INSERT ON public.reminder_dispatch_log TO authenticated;

-- ============================================================================
-- 5. ROW LEVEL SECURITY & POLICY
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
-- 6. ROLE ADMIN
-- ============================================================================

UPDATE auth.users
SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
WHERE email = 'bayu.choirulimam@gmail.com';

-- ============================================================================
-- 7. MUAT ULANG SCHEMA CACHE POSTGREST
-- Tanpa ini, PostgREST masih menjawab PGRST205 walau tabel sudah dibuat.
-- ============================================================================

NOTIFY pgrst, 'reload schema';
