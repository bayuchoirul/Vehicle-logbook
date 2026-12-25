-- ============================================================================
-- Perbaikan RLS: pemilik baris boleh menulis datanya sendiri
-- ============================================================================
-- Gejala: menyimpan perjalanan/BBM/servis gagal dengan
--   403 {"code":"42501","message":"new row violates row-level security policy
--        for table \"trips\""}
-- Penyebab: satu-satunya policy tulis adalah *_admin_write_policy yang memakai
--   public.is_admin(). Pengguna non-admin tidak punya policy INSERT/UPDATE/DELETE
--   sama sekali, sehingga setiap penulisan ditolak RLS.
-- Perbaikan: tambahkan policy per pemilik baris. Policy Postgres bersifat
--   permissive (digabung dengan OR), jadi policy admin tetap berlaku dan admin
--   masih bisa mengelola data lintas pengguna.
--
-- Aman dijalankan berulang kali (idempoten).
-- Jalankan di Supabase SQL Editor, lalu muat ulang schema cache PostgREST.
-- ============================================================================

-- vehicles
DROP POLICY IF EXISTS "vehicles_insert_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_update_own" ON public.vehicles;
DROP POLICY IF EXISTS "vehicles_delete_own" ON public.vehicles;

CREATE POLICY "vehicles_insert_own" ON public.vehicles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "vehicles_update_own" ON public.vehicles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "vehicles_delete_own" ON public.vehicles
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- fuel_logs
DROP POLICY IF EXISTS "fuel_logs_insert_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_update_own" ON public.fuel_logs;
DROP POLICY IF EXISTS "fuel_logs_delete_own" ON public.fuel_logs;

CREATE POLICY "fuel_logs_insert_own" ON public.fuel_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "fuel_logs_update_own" ON public.fuel_logs
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "fuel_logs_delete_own" ON public.fuel_logs
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- maintenance_logs
DROP POLICY IF EXISTS "maintenance_logs_insert_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_update_own" ON public.maintenance_logs;
DROP POLICY IF EXISTS "maintenance_logs_delete_own" ON public.maintenance_logs;

CREATE POLICY "maintenance_logs_insert_own" ON public.maintenance_logs
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "maintenance_logs_update_own" ON public.maintenance_logs
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "maintenance_logs_delete_own" ON public.maintenance_logs
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- trips
DROP POLICY IF EXISTS "trips_insert_own" ON public.trips;
DROP POLICY IF EXISTS "trips_update_own" ON public.trips;
DROP POLICY IF EXISTS "trips_delete_own" ON public.trips;

CREATE POLICY "trips_insert_own" ON public.trips
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "trips_update_own" ON public.trips
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "trips_delete_own" ON public.trips
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';
