-- ============================================================================
-- Diagnostik RLS: kenapa INSERT ke public.trips masih 403?
-- ============================================================================
-- Jalankan di Supabase SQL Editor project yang BENAR (yang dipakai aplikasi).
-- Project yang dipakai deployment sekarang: kfwnxkglccrktwgnzzyj
-- Project lama yang tidak dipakai: ckrfzaquumawvrrwfzja
--
-- Policy yang "already exists" bisa berada di project lain. Skrip ini
-- membuktikan apakah policy benar-benar ada di project tempat Anda menempel SQL.
-- ============================================================================

-- 1. Policy apa saja yang ada di public.trips, dan bagaimana definisinya?
SELECT policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'trips'
ORDER BY policyname;

-- 2. Apakah RLS aktif di tabelnya?
SELECT relname, relrowsecurity AS rls_enabled, relforcerowsecurity AS rls_forced
FROM pg_class
WHERE oid = 'public.trips'::regclass;

-- 3. Apakah role authenticated punya hak tabel?
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'trips'
  AND grantee IN ('anon', 'authenticated', 'service_role')
ORDER BY grantee, privilege_type;

-- 4. Apakah kolom user_id ada dan default-nya auth.uid()?
SELECT column_name, data_type, column_default, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'trips' AND column_name = 'user_id';

-- 5. Berapa baris yang sudah tersimpan, dan siapa pemiliknya?
SELECT user_id, count(*) AS jumlah
FROM public.trips
GROUP BY user_id
ORDER BY jumlah DESC;

-- ============================================================================
-- Cara membaca hasilnya
-- ============================================================================
-- Query 1 harus memuat trips_insert_own, trips_update_own, trips_delete_own.
--   - Kosong / hanya trips_select_policy + trips_admin_write_policy
--     => policy belum ada di project ini. Jalankan database/fix-rls-owner-write.sql
--        di project ini (perhatikan project ref di URL dashboard).
--   - Ada, tetapi with_check bukan (user_id = auth.uid())
--     => definisinya salah. Jalankan ulang database/fix-rls-owner-write.sql
--        (file itu memakai DROP POLICY IF EXISTS, jadi aman diulang).
-- Query 2 harus rls_enabled = true.
-- Query 3 harus memuat INSERT/UPDATE/DELETE untuk authenticated.
-- ============================================================================
