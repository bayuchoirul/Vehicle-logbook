-- ============================================================================
-- Migrasi: tabel "trips" untuk fitur Catat Perjalanan
-- Tanggal: 2026-12-24
--
-- Jalankan seluruh file ini di Supabase Dashboard -> SQL Editor -> Run.
-- Bersifat idempotent: aman dijalankan berulang kali.
--
-- PENTING — urutan pemasangan:
--   1. database/schema.sql  (membuat public.vehicles, fuel_logs, dll.)
--   2. file ini             (melengkapi public.trips)
--
-- File ini sengaja TIDAK bergantung pada tabel lain. Foreign key ke
-- public.vehicles dan auth.users hanya dipasang bila tabelnya benar-benar ada,
-- sehingga skrip tidak pernah gagal dengan 42P01 "relation does not exist".
-- ============================================================================

-- 1. Tabel -------------------------------------------------------------------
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

-- 2. Kolom yang mungkin tertinggal pada tabel versi lama ----------------------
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

-- 3. Index -------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_trips_vehicle_date ON public.trips(vehicle_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_trips_user_id ON public.trips(user_id);

-- 4. Foreign key kondisional -------------------------------------------------
-- Dipasang hanya bila tabel rujukannya sudah ada, agar skrip tetap jalan pada
-- database yang belum dimigrasi.
DO $$
BEGIN
  IF to_regclass('public.vehicles') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'trips_vehicle_id_fkey'
     ) THEN
    ALTER TABLE public.trips
      ADD CONSTRAINT trips_vehicle_id_fkey
      FOREIGN KEY (vehicle_id) REFERENCES public.vehicles(id) ON DELETE CASCADE;
  ELSIF to_regclass('public.vehicles') IS NULL THEN
    RAISE NOTICE 'public.vehicles belum ada: FK trips.vehicle_id dilewati. Jalankan database/schema.sql.';
  END IF;

  IF to_regclass('auth.users') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint WHERE conname = 'trips_user_id_fkey'
     ) THEN
    ALTER TABLE public.trips
      ADD CONSTRAINT trips_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 5. Hak akses tabel untuk role Supabase -------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO authenticated;

-- 6. Row Level Security ------------------------------------------------------
-- Sebelumnya public.trips tidak pernah di-ENABLE ROW LEVEL SECURITY, sehingga
-- policy di bawah ini tidak pernah berlaku.
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;

-- Policy tulis memakai public.is_admin(); buat ulang bila belum ada.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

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

-- 7. Pastikan akun admin punya klaim role di JWT -----------------------------
-- Policy tulis memakai public.is_admin() yang membaca app_metadata.role dari
-- JWT. Setelah menjalankan ini, LOGOUT lalu LOGIN ulang agar token baru memuat
-- klaim tersebut.
UPDATE auth.users
SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
WHERE email = 'bayu.choirulimam@gmail.com';

-- 8. Muat ulang schema cache PostgREST ---------------------------------------
NOTIFY pgrst, 'reload schema';
