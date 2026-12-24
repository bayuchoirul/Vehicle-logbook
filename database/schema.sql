-- ============================================================================
-- Vehicle Logbook — Consolidated Supabase PostgreSQL Schema, Migration, RLS & Seed
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES, IDEMPOTENT COLUMN UPGRADES & INDEXES
-- ============================================================================

-- 1.1 Vehicles Table
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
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

ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_vehicle_type_check'
  ) THEN
    ALTER TABLE public.vehicles
      ADD CONSTRAINT vehicles_vehicle_type_check
      CHECK (vehicle_type IN ('matic', 'bebek'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON public.vehicles(user_id);

-- 1.2 Fuel Logs Table
CREATE TABLE IF NOT EXISTS public.fuel_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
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

ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE CASCADE;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS logged_at DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS odometer_km NUMERIC(10, 1) DEFAULT 0;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS liters NUMERIC(8, 3) DEFAULT 0;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS price_per_liter NUMERIC(10, 2) DEFAULT 0;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12, 2) DEFAULT 0;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS fuel_brand TEXT DEFAULT 'Pertamax';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS station_name TEXT DEFAULT '';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS is_full_tank BOOLEAN DEFAULT true;
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
ALTER TABLE public.fuel_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.fuel_logs ALTER COLUMN user_id SET DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS idx_fuel_logs_vehicle_date ON public.fuel_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_user_id ON public.fuel_logs(user_id);

-- 1.3 Maintenance Logs Table
CREATE TABLE IF NOT EXISTS public.maintenance_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  logged_at DATE NOT NULL DEFAULT CURRENT_DATE,
  odometer_km NUMERIC(10, 1) NOT NULL CHECK (odometer_km >= 0),
  category TEXT NOT NULL DEFAULT 'other' CHECK (
    category IN ('oil_change', 'cvt_belt', 'tires', 'brakes', 'battery', 'tune_up', 'other')
  ),
  title TEXT NOT NULL CHECK (char_length(trim(title)) > 0),
  workshop_name TEXT DEFAULT '',
  total_cost NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  next_due_km NUMERIC(10, 1) NULL CHECK (next_due_km IS NULL OR next_due_km >= 0),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE CASCADE;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS logged_at DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS odometer_km NUMERIC(10, 1) DEFAULT 0;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'other';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS title TEXT;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS workshop_name TEXT DEFAULT '';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS total_cost NUMERIC(12, 2) DEFAULT 0;
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS next_due_km NUMERIC(10, 1);
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS notes TEXT DEFAULT '';
ALTER TABLE public.maintenance_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.maintenance_logs ALTER COLUMN user_id SET DEFAULT auth.uid();

CREATE INDEX IF NOT EXISTS idx_maintenance_logs_vehicle_date ON public.maintenance_logs(vehicle_id, logged_at DESC, odometer_km DESC);
CREATE INDEX IF NOT EXISTS idx_maintenance_logs_user_id ON public.maintenance_logs(user_id);

-- 1.3b Trips Table (point A to point B, for fuel-consumption trend analysis)
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  started_at DATE NOT NULL DEFAULT CURRENT_DATE,
  origin TEXT NOT NULL CHECK (char_length(trim(origin)) > 0),
  destination TEXT NOT NULL CHECK (char_length(trim(destination)) > 0),
  distance_km NUMERIC(10, 1) NOT NULL CHECK (distance_km > 0),
  odometer_start NUMERIC(10, 1) NULL CHECK (odometer_start IS NULL OR odometer_start >= 0),
  odometer_end NUMERIC(10, 1) NULL CHECK (odometer_end IS NULL OR odometer_end >= 0),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE CASCADE;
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

-- 1.4 Vehicle Component Rules Table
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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicle_component_rules_vehicle_type_check'
  ) THEN
    ALTER TABLE public.vehicle_component_rules
      ADD CONSTRAINT vehicle_component_rules_vehicle_type_check
      CHECK (vehicle_type IN ('all', 'matic', 'bebek'));
  END IF;
END $$;

-- 1.5 Fuel Prices Master Table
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

-- 1.6 Relax NOT NULL constraints on any legacy columns from older schema versions
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name IN ('vehicles', 'fuel_logs', 'maintenance_logs')
      AND is_nullable = 'NO'
      AND column_name NOT IN (
        'id', 'user_id', 'vehicle_id', 'name', 'logged_at',
        'odometer_km', 'liters', 'price_per_liter', 'total_cost', 'title'
      )
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN %I DROP NOT NULL',
      rec.table_name,
      rec.column_name
    );
  END LOOP;
END;
$$;

-- 1.7 Reminder Dispatch Log Table
CREATE TABLE IF NOT EXISTS public.reminder_dispatch_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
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

ALTER TABLE public.reminder_dispatch_log ADD COLUMN IF NOT EXISTS stage TEXT NOT NULL DEFAULT 'h3';

-- Database lama memakai UNIQUE tanpa kolom stage, yang akan memblokir tahap
-- berikutnya untuk tanggal jatuh tempo yang sama.
ALTER TABLE public.reminder_dispatch_log
  DROP CONSTRAINT IF EXISTS reminder_dispatch_log_vehicle_id_reminder_kind_due_date_channel_key;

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
END;
$$;

CREATE INDEX IF NOT EXISTS idx_reminder_dispatch_due
  ON public.reminder_dispatch_log(reminder_kind, due_date DESC);

-- ============================================================================
-- 2. FUNCTIONS & TRIGGERS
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

-- ============================================================================
-- 3. ADMIN ROLE & ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Tetapkan role 'admin' pada akun utama
UPDATE auth.users
SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
WHERE email = 'bayu.choirulimam@gmail.com';

-- Fungsi helper pengecekan role admin dari JWT
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_component_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fuel_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_dispatch_log ENABLE ROW LEVEL SECURITY;

-- Vehicles Policies (Read: authenticated, Write: admin only)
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

-- Fuel Logs Policies (Read: authenticated, Write: admin only)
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

-- Trips Policies (Read: authenticated, Write: admin only)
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

-- Maintenance Logs Policies (Read: authenticated, Write: admin only)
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

-- Reference Catalog Policies (Read-only for authenticated)
DROP POLICY IF EXISTS "Authenticated users can read vehicle_component_rules" ON public.vehicle_component_rules;
CREATE POLICY "Authenticated users can read vehicle_component_rules"
  ON public.vehicle_component_rules
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "fuel_prices_select_authenticated" ON public.fuel_prices;
DROP POLICY IF EXISTS "Authenticated users can read fuel_prices" ON public.fuel_prices;
CREATE POLICY "fuel_prices_select_authenticated"
  ON public.fuel_prices
  FOR SELECT TO authenticated
  USING (true);

-- ============================================================================
-- 4. SEED & MASTER DATA (COMPONENT RULES & FUEL PRICES)
-- ============================================================================

-- 4.1 Seed Awal Aturan Komponen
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

-- 4.2 Klasifikasikan tipe motor (matic / bebek) pada rules & tabel vehicles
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

-- 4.3 Tambahkan aturan komponen spesifik (matic, bebek, umum)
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

-- 4.4 Seed & Perbarui Harga BBM (17 Produk: Pertamina, Shell, BP, Vivo)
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

-- ============================================================================
-- 5. KOREKSI DATA ODOMETER & LOG PAJAK TAHUNAN (VEHICLE SPECIFIC)
-- ============================================================================

BEGIN;

-- 5.1 Pastikan initial_odometer_km sesuai dengan log awal (52.840 km)
UPDATE public.vehicles
SET initial_odometer_km = 52840
WHERE id = '60451307-366d-40d5-9ce0-5f003e429893';

-- 5.2 Perbaiki baris di maintenance_logs & fuel_logs yang odometernya typo 6 digit (> 100.000 km) ke 53013
UPDATE public.maintenance_logs
SET odometer_km = 53013
WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
  AND odometer_km > 100000;

UPDATE public.fuel_logs
SET odometer_km = 53013
WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
  AND odometer_km > 100000;

-- 5.3 Catat pelunasan Pajak Tahunan (STNK) 2026 di odometer 53013 jika belum ada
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

COMMIT;

-- ============================================================================
-- 6. RELOAD POSTGREST SCHEMA CACHE & VERIFICATION QUERIES
-- ============================================================================

NOTIFY pgrst, 'reload schema';

-- Verifikasi role admin
SELECT
  id,
  email,
  raw_app_meta_data ->> 'role' AS role,
  email_confirmed_at,
  created_at
FROM auth.users
WHERE email = 'bayu.choirulimam@gmail.com';

-- Verifikasi ringkasan odometer kendaraan
SELECT
  v.id,
  v.name,
  v.plate_number,
  v.vehicle_type,
  v.initial_odometer_km,
  v.current_odometer_km,
  v.tax_due_date,
  v.plate_due_date,
  (SELECT MIN(odometer_km) FROM public.fuel_logs WHERE vehicle_id = v.id) AS min_fuel_odo,
  (SELECT MAX(odometer_km) FROM public.fuel_logs WHERE vehicle_id = v.id) AS max_fuel_odo,
  (SELECT MIN(odometer_km) FROM public.maintenance_logs WHERE vehicle_id = v.id) AS min_maint_odo,
  (SELECT MAX(odometer_km) FROM public.maintenance_logs WHERE vehicle_id = v.id) AS max_maint_odo
FROM public.vehicles v;

-- Verifikasi kronologi log gabungan
SELECT 'fuel' AS sumber, id, logged_at, odometer_km, liters, total_cost, fuel_brand AS detail
FROM public.fuel_logs
WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
UNION ALL
SELECT 'maint' AS sumber, id, logged_at, odometer_km, NULL AS liters, total_cost, title AS detail
FROM public.maintenance_logs
WHERE vehicle_id = '60451307-366d-40d5-9ce0-5f003e429893'
ORDER BY logged_at ASC;

ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS whatsapp_number TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT DEFAULT '';
ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS oil_change_interval_months INTEGER NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.reminder_dispatch_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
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

ALTER TABLE public.reminder_dispatch_log ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
