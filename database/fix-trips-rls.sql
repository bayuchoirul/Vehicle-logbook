-- ============================================================================
-- Perbaiki RLS public.trips (INSERT/UPDATE/DELETE ditolak 403 / 42501)
-- ============================================================================
-- Jalankan di Supabase SQL Editor project kfwnxkglccrktwgnzzyj.
--
-- Kenapa file ini ada padahal fix-rls-owner-write.sql sudah ada:
--   Di project ini INSERT ke public.fuel_logs BERHASIL (201), tetapi INSERT ke
--   public.trips gagal 403 42501. Artinya policy tulis milik pemilik baris ada
--   untuk fuel_logs, tetapi tidak ada untuk trips. Skrip ini hanya menyentuh
--   trips dan bersifat idempoten: DROP IF EXISTS lebih dulu, jadi tidak akan
--   gagal dengan 42710 "policy already exists".
--
-- Hasil akhir skrip ini adalah tabel verifikasi: tiga baris trips_*_own.
-- ============================================================================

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

-- Verifikasi: harus muncul tiga baris trips_insert_own / update / delete,
-- masing-masing dengan roles {authenticated} dan with_check berisi auth.uid().
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'trips'
ORDER BY policyname;
