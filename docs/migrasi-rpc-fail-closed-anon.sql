-- ============================================================================
-- MIGRASI: RPC HONORARIUM FAIL-CLOSED UNTUK ANON
-- (Perbaiki lubang keamanan: guard RPC fail-open untuk pengguna anonim)
-- ============================================================================
-- TEMUAN (30 Nov 2026, terverifikasi empiris):
--   `honorarium_current_access()` memakai
--     SELECT ... FROM auth.users u ... WHERE u.id = auth.uid()
--   Untuk anon (tanpa JWT), auth.uid() NULL sehingga helper mengembalikan
--   0 BARIS. Semua RPC lalu memakai pola:
--     SELECT * INTO acc FROM public.honorarium_current_access();
--     IF NOT acc.can_manage THEN RAISE EXCEPTION 'Akses ditolak...' ...; END IF;
--   Bila 0 baris, acc berisi NULL semua -> `NOT NULL` = NULL -> IF dianggap
--   false -> RAISE tidak jalan -> INSERT/UPDATE tetap berjalan. FAIL-OPEN.
--   Ditambah EXECUTE fungsi RPC belum pernah dicabut dari PUBLIC, sehingga
--   anon bisa memanggil RPC lewat PostgREST.
--   Bukti: probe anon POST /rest/v1/rpc/honorarium_save_tugas (6 arg, dummy
--   PROBE) mengembalikan HTTP 204 — fungsi jalan sampai selesai dan sempat
--   membuat 1 baris sampah di honorarium_tugas_tambahan (periode 'PROBE').
--
-- PERBAIKAN (tiga lapis, semantik untuk user sah TIDAK berubah):
--   1. Helper `honorarium_current_access()` SELALU mengembalikan tepat 1
--      baris (titik choke): untuk anon, baris berisi nilai kosong
--      (email '', jabatan '', can_manage false). Definisi terbaru helper
--      dipertahankan (dari docs/migrasi-honor-blokir-operator.sql:
--      can_manage hanya true untuk MUZAINI AL KAHFI & RIZIEQ NIZAR).
--   2. Guard di SETIAP RPC dibuat fail-closed: `IF NOT FOUND OR NOT
--      coalesce(acc.can_manage, false)` (dan perbandingan jabatan dibungkus
--      coalesce(acc.jabatan, '')), sehingga 0 baris / NULL ikut ditolak.
--   3. Defense in depth: `REVOKE EXECUTE ... FROM PUBLIC` untuk semua
--      fungsi honorarium_*, lalu `GRANT EXECUTE ... TO authenticated`
--      (grant yang sudah ada diulangi supaya lengkap). Pemanggilan normal
--      dari aplikasi tetap jalan karena halaman honorarium memakai client
--      Supabase dengan sesi user login (peran authenticated).
--   Fungsi yang didefinisi ulang di bawah ini MENYALIN definisi terakhir
--   yang ada di repo (hanya baris guard yang diubah):
--     - honorarium_current_access : migrasi-honor-blokir-operator.sql
--     - honorarium_save_master, approve_kepsek, approve_yayasan,
--       pay_bendahara, save_tugas 5-arg, delete_tugas
--                               : migrasi-rpc-otorisasi-honor.sql
--     - honorarium_save_rekap    : migrasi-piket-rekap.sql (versi terbaru,
--       sudah termasuk kolom piket)
--     - honorarium_save_tugas 6-arg : migrasi-tugas-tambahan-tanpa-kbm.sql
--   honorarium_log_audit TIDAK didefinisi ulang (sengaja tanpa guard karena
--   non-blocking; akses anon ke sana ditutup oleh REVOKE di bawah).
--
-- URUTAN: jalankan migrasi ini DULU di SQL Editor Supabase, BARU merge PR.
-- Tidak ada perubahan kode aplikasi, jadi TIDAK perlu `npm run build`.
-- Idempotent: CREATE OR REPLACE, ADD COLUMN IF NOT EXISTS, REVOKE/GRANT dan
-- DELETE di bawah aman diulang (REVOKE yang sudah dicabut hanya warning).
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. BERSIHKAN BARIS SAMPAH DARI PROBE (sudah dihapus manual oleh Ketua
--    30 Nov ~19:12 WIB, jadi kemungkinan cocok 0 baris — tetap aman).
-- ============================================================================
DELETE FROM public.honorarium_tugas_tambahan
WHERE periode = 'PROBE'
  AND nama_kegiatan = 'PROBE'
  AND tanggal = '2026-11-30';

-- ============================================================================
-- 1. HELPER — selalu kembalikan tepat 1 baris (titik choke fail-closed).
--    Salinan persis migrasi-honor-blokir-operator.sql, hanya klausa FROM
--    `me` yang diubah: dari `FROM auth.users u ... WHERE u.id = auth.uid()`
--    (0 baris untuk anon) menjadi LEFT JOIN dari satu baris auth.uid().
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_current_access()
 RETURNS TABLE(email text, nama text, nama_txt text, jabatan text, guru_role text, is_pengurus boolean, can_manage boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH me AS (
    -- Selalu 1 baris: untuk anon (auth.uid() NULL) baris ini berisi NULL
    -- semua -> email '', jabatan '', can_manage false. Untuk user login,
    -- hasilnya sama persis seperti sebelumnya.
    SELECT g.*
    FROM (SELECT auth.uid() AS uid) s
    LEFT JOIN auth.users u ON u.id = s.uid
    LEFT JOIN public.guru g ON lower(g.email) = lower(u.email)
  ),
  norm AS (
    SELECT
      me.email,
      me.nama_lengkap,
      btrim(regexp_replace(coalesce(me.nama_lengkap, ''), '[[:space:]]+', ' ', 'g')) AS nama_norm,
      me.jabatan,
      me.role
    FROM me
  )
  SELECT
    lower(coalesce(n.email, '')),
    upper(n.nama_norm),
    n.nama_norm,
    lower(coalesce(n.jabatan, '')),
    coalesce(n.role, ''),
    upper(n.nama_norm) IN ('MUZAINI AL KAHFI','RIZIEQ NIZAR'),
    upper(n.nama_norm) IN ('MUZAINI AL KAHFI','RIZIEQ NIZAR')
  FROM norm n
$function$;

GRANT EXECUTE ON FUNCTION public.honorarium_current_access() TO authenticated;

-- ============================================================================
-- 2. SIMPAN MASTER (tarif + potongan + penerima) — Pengurus Utama
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_save_master(
  p_pengaturan jsonb DEFAULT '[]'::jsonb,
  p_potongan jsonb DEFAULT '[]'::jsonb,
  p_penerima jsonb DEFAULT '[]'::jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
  v_by text;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: tolak bila helper tidak mengembalikan baris (NOT FOUND)
  -- atau can_manage bukan true (NULL ikut ditolak oleh coalesce).
  IF NOT FOUND OR NOT coalesce(acc.can_manage, false) THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengurus Utama yang dapat menyimpan Master'
      USING ERRCODE = '42501';
  END IF;
  v_by := acc.nama_txt;

  -- Tarif global (satu baris)
  INSERT INTO public.honorarium_pengaturan
    (id, tarif_jp, tarif_transport_harian, tarif_piket, tunjangan_wali_kelas, updated_by, updated_at)
  SELECT
    coalesce((x->>'id')::uuid, gen_random_uuid()),
    (x->>'tarif_jp')::numeric,
    (x->>'tarif_transport_harian')::numeric,
    (x->>'tarif_piket')::numeric,
    (x->>'tunjangan_wali_kelas')::numeric,
    v_by, v_now
  FROM jsonb_array_elements(p_pengaturan) x
  ON CONFLICT (id) DO UPDATE SET
    tarif_jp = EXCLUDED.tarif_jp,
    tarif_transport_harian = EXCLUDED.tarif_transport_harian,
    tarif_piket = EXCLUDED.tarif_piket,
    tunjangan_wali_kelas = EXCLUDED.tunjangan_wali_kelas,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  -- Potongan dinamis
  INSERT INTO public.honorarium_potongan
    (id, nama, aktif, tipe, nilai, urutan, updated_by, updated_at)
  SELECT
    coalesce((x->>'id')::uuid, gen_random_uuid()),
    x->>'nama',
    coalesce((x->>'aktif')::boolean, true),
    x->>'tipe',
    (x->>'nilai')::numeric,
    (x->>'urutan')::integer,
    v_by, v_now
  FROM jsonb_array_elements(p_potongan) x
  ON CONFLICT (id) DO UPDATE SET
    nama = EXCLUDED.nama,
    aktif = EXCLUDED.aktif,
    tipe = EXCLUDED.tipe,
    nilai = EXCLUDED.nilai,
    urutan = EXCLUDED.urutan,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;

  -- Penerima (unik per guru_id)
  INSERT INTO public.honorarium_penerima
    (id, guru_id, aktif, status, tunjangan_jabatan, tunjangan_masa_kerja,
     pembina, wali_kelas, infaq_nominal, updated_by, updated_at)
  SELECT
    coalesce((x->>'id')::uuid, gen_random_uuid()),
    (x->>'guru_id')::bigint,
    coalesce((x->>'aktif')::boolean, true),
    x->>'status',
    (x->>'tunjangan_jabatan')::numeric,
    (x->>'tunjangan_masa_kerja')::numeric,
    (x->>'pembina')::numeric,
    coalesce((x->>'wali_kelas')::boolean, false),
    (x->>'infaq_nominal')::numeric,
    v_by, v_now
  FROM jsonb_array_elements(p_penerima) x
  ON CONFLICT (guru_id) DO UPDATE SET
    aktif = EXCLUDED.aktif,
    status = EXCLUDED.status,
    tunjangan_jabatan = EXCLUDED.tunjangan_jabatan,
    tunjangan_masa_kerja = EXCLUDED.tunjangan_masa_kerja,
    pembina = EXCLUDED.pembina,
    wali_kelas = EXCLUDED.wali_kelas,
    infaq_nominal = EXCLUDED.infaq_nominal,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_save_master(jsonb, jsonb, jsonb) TO authenticated;

-- ============================================================================
-- 3. SIMPAN REKAP BULANAN — Pengurus Utama atau Yayasan (tahap Yayasan)
--    Salinan persis migrasi-piket-rekap.sql (definisi terbaru, sudah termasuk
--    kolom piket); hanya guard diubah. Kolom piket dipastikan ada dulu
--    (pengaman bila migrasi piket belum dijalankan).
-- ============================================================================
ALTER TABLE public.honorarium_rekap
  ADD COLUMN IF NOT EXISTS piket numeric NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.honorarium_save_rekap(
  p_rows jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
  v_by text;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();

  -- Akses: Pengurus/Operator (can_manage) atau Yayasan pada tahap Yayasan.
  -- FAIL-CLOSED: NOT FOUND (helper 0 baris) atau can_manage NULL/false
  -- langsung ditolak; perbandingan jabatan dibungkus coalesce supaya
  -- NULL tidak lolos sebagai "bukan yayasan -> boleh".
  IF NOT FOUND OR NOT coalesce(acc.can_manage, false) THEN
    IF coalesce(acc.jabatan, '') NOT LIKE '%yayasan%' THEN
      RAISE EXCEPTION 'Akses ditolak: hanya Pengurus/Operator atau Yayasan yang dapat menyimpan Rekap'
        USING ERRCODE = '42501';
    END IF;
    -- Yayasan hanya boleh mengedit periode yang SUDAH disahkan Kepala Sekolah.
    IF EXISTS (
      SELECT 1
      FROM public.honorarium_rekap r
      WHERE r.periode IN (SELECT x->>'periode' FROM jsonb_array_elements(p_rows) x)
        AND (r.disahkan_kepsek_at IS NULL AND r.confirmed_at IS NULL)
    ) THEN
      RAISE EXCEPTION 'Periode belum disahkan Kepala Sekolah — Yayasan belum dapat mengedit'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_by := acc.nama_txt;

  -- Kunci periode yang sudah bergerak ke tahap berikutnya / dibayar
  -- (termasuk setelah Yayasan menyetujui => terkunci kembali).
  IF EXISTS (
    SELECT 1
    FROM public.honorarium_rekap r
    WHERE r.periode IN (SELECT x->>'periode' FROM jsonb_array_elements(p_rows) x)
      AND (r.status = 'PAID' OR r.disahkan_yayasan_at IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Periode ini sudah melewati persetujuan/dibayar (terkunci) — tidak dapat menyimpan Rekap';
  END IF;

  INSERT INTO public.honorarium_rekap
    (periode, guru_id, jumlah_jp, transport_hari,
     tunjangan_jabatan, tunjangan_masa_kerja, pembina, wali_kelas, tugas_tambahan,
     piket, potongan, total_potongan, total_bersih, status, catatan, updated_by, updated_at)
  SELECT
    x->>'periode',
    (x->>'guru_id')::bigint,
    (x->>'jumlah_jp')::integer,
    (x->>'transport_hari')::integer,
    (x->>'tunjangan_jabatan')::numeric,
    (x->>'tunjangan_masa_kerja')::numeric,
    (x->>'pembina')::numeric,
    (x->>'wali_kelas')::numeric,
    (x->>'tugas_tambahan')::numeric,
    coalesce((x->>'piket')::numeric, 0),
    coalesce(x->'potongan', '[]'::jsonb),
    (x->>'total_potongan')::numeric,
    (x->>'total_bersih')::numeric,
    coalesce(x->>'status', 'DRAFT'),
    x->>'catatan',
    v_by, v_now
  FROM jsonb_array_elements(p_rows) x
  ON CONFLICT (periode, guru_id) DO UPDATE SET
    jumlah_jp = EXCLUDED.jumlah_jp,
    transport_hari = EXCLUDED.transport_hari,
    tunjangan_jabatan = EXCLUDED.tunjangan_jabatan,
    tunjangan_masa_kerja = EXCLUDED.tunjangan_masa_kerja,
    pembina = EXCLUDED.pembina,
    wali_kelas = EXCLUDED.wali_kelas,
    tugas_tambahan = EXCLUDED.tugas_tambahan,
    piket = EXCLUDED.piket,
    potongan = EXCLUDED.potongan,
    total_potongan = EXCLUDED.total_potongan,
    total_bersih = EXCLUDED.total_bersih,
    status = EXCLUDED.status,
    catatan = EXCLUDED.catatan,
    updated_by = EXCLUDED.updated_by,
    updated_at = EXCLUDED.updated_at;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_save_rekap(jsonb) TO authenticated;

-- ============================================================================
-- 4. PERSETUJUAN KEPALA SEKOLAH — KS SMP
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_approve_kepsek(
  p_periode text
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
  n integer;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: jabatan NULL/'' tidak pernah cocok '%kepala%'; NOT FOUND
  -- ikut ditolak.
  IF NOT FOUND OR NOT (coalesce(acc.jabatan, '') LIKE '%kepala%' AND coalesce(acc.jabatan, '') NOT LIKE '%smk%') THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Kepala Sekolah yang dapat menyetujui'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.honorarium_rekap WHERE periode = p_periode AND status = 'PAID') THEN
    RAISE EXCEPTION 'Periode sudah dibayar & terkunci (PAID)';
  END IF;
  IF EXISTS (SELECT 1 FROM public.honorarium_rekap
             WHERE periode = p_periode AND (disahkan_kepsek_at IS NOT NULL OR confirmed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Periode ini sudah disetujui Kepala Sekolah';
  END IF;

  UPDATE public.honorarium_rekap SET
    confirmed_by = acc.nama_txt,
    confirmed_at = v_now,
    disahkan_kepsek_by = acc.nama_txt,
    disahkan_kepsek_at = v_now,
    alur = 'yayasan',
    updated_by = acc.nama_txt,
    updated_at = v_now
  WHERE periode = p_periode;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_approve_kepsek(text) TO authenticated;

-- ============================================================================
-- 5. PERSETUJUAN YAYASAN
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_approve_yayasan(
  p_periode text
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
  n integer;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: jabatan NULL/'' -> NOT LIKE bernilai true -> ditolak.
  IF NOT FOUND OR coalesce(acc.jabatan, '') NOT LIKE '%yayasan%' THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Yayasan yang dapat menyetujui tahap ini'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.honorarium_rekap WHERE periode = p_periode AND status = 'PAID') THEN
    RAISE EXCEPTION 'Periode sudah dibayar & terkunci (PAID)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.honorarium_rekap
                 WHERE periode = p_periode AND (disahkan_kepsek_at IS NOT NULL OR confirmed_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'Belum disetujui Kepala Sekolah';
  END IF;
  IF EXISTS (SELECT 1 FROM public.honorarium_rekap
             WHERE periode = p_periode AND disahkan_yayasan_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Periode ini sudah disetujui Yayasan';
  END IF;

  UPDATE public.honorarium_rekap SET
    disahkan_yayasan_by = acc.nama_txt,
    disahkan_yayasan_at = v_now,
    alur = 'bendahara',
    updated_by = acc.nama_txt,
    updated_at = v_now
  WHERE periode = p_periode;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_approve_yayasan(text) TO authenticated;

-- ============================================================================
-- 6. KONFIRMASI PEMBAYARAN BENDAHARA — Bendahara (PAID)
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_pay_bendahara(
  p_periode text
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
  n integer;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: jabatan NULL/'' -> NOT LIKE bernilai true -> ditolak.
  IF NOT FOUND OR coalesce(acc.jabatan, '') NOT LIKE '%bendahara%' THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Bendahara yang dapat menandai dibayar'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM public.honorarium_rekap WHERE periode = p_periode AND status = 'PAID') THEN
    RAISE EXCEPTION 'Periode sudah dibayar & terkunci (PAID)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.honorarium_rekap
                 WHERE periode = p_periode AND disahkan_yayasan_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Belum disetujui Yayasan';
  END IF;

  UPDATE public.honorarium_rekap SET
    status = 'PAID',
    alur = 'selesai',
    dibayar_bendahara_by = acc.nama_txt,
    dibayar_bendahara_at = v_now,
    updated_by = acc.nama_txt,
    updated_at = v_now
  WHERE periode = p_periode;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_pay_bendahara(text) TO authenticated;

-- ============================================================================
-- 7. TUGAS TAMBAHAN (insert) — Pengurus Utama, overload 5-arg (lama)
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_save_tugas(
  p_periode text,
  p_tanggal date,
  p_nama_kegiatan text,
  p_guru_ids bigint[],
  p_nominal numeric
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: tolak bila helper tidak mengembalikan baris (NOT FOUND)
  -- atau can_manage bukan true (NULL ikut ditolak oleh coalesce).
  IF NOT FOUND OR NOT coalesce(acc.can_manage, false) THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengurus Utama yang dapat mencatat tugas'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.honorarium_tugas_tambahan
    (periode, tanggal, nama_kegiatan, guru_ids, nominal, updated_by, updated_at)
  VALUES (p_periode, p_tanggal, p_nama_kegiatan, p_guru_ids, p_nominal, acc.nama_txt, v_now);
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric) TO authenticated;

-- ============================================================================
-- 8. TUGAS TAMBAHAN (insert) — Pengurus Utama, overload 6-arg (tanpa_kbm)
--    Salinan persis migrasi-tugas-tambahan-tanpa-kbm.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_save_tugas(
  p_periode text,
  p_tanggal date,
  p_nama_kegiatan text,
  p_guru_ids bigint[],
  p_nominal numeric,
  p_tanpa_kbm boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: tolak bila helper tidak mengembalikan baris (NOT FOUND)
  -- atau can_manage bukan true (NULL ikut ditolak oleh coalesce).
  IF NOT FOUND OR NOT coalesce(acc.can_manage, false) THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengurus Utama yang dapat mencatat tugas'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.honorarium_tugas_tambahan
    (periode, tanggal, nama_kegiatan, guru_ids, nominal, tanpa_kbm, updated_by, updated_at)
  VALUES (p_periode, p_tanggal, p_nama_kegiatan, p_guru_ids, p_nominal, coalesce(p_tanpa_kbm, false), acc.nama_txt, v_now);
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric, boolean) TO authenticated;

-- ============================================================================
-- 9. TUGAS TAMBAHAN (delete) — Pengurus Utama
--    Salinan persis migrasi-rpc-otorisasi-honor.sql; hanya guard diubah.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.honorarium_delete_tugas(
  p_id uuid
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acc RECORD;
BEGIN
  SELECT * INTO acc FROM public.honorarium_current_access();
  -- FAIL-CLOSED: tolak bila helper tidak mengembalikan baris (NOT FOUND)
  -- atau can_manage bukan true (NULL ikut ditolak oleh coalesce).
  IF NOT FOUND OR NOT coalesce(acc.can_manage, false) THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengurus Utama yang dapat menghapus tugas'
      USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.honorarium_tugas_tambahan WHERE id = p_id;
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_delete_tugas(uuid) TO authenticated;

-- ============================================================================
-- 10. DEFENSE IN DEPTH — cabut EXECUTE dari PUBLIC untuk semua fungsi
--     honorarium_*, lalu berikan lagi ke authenticated (yang sudah ada
--     diulangi supaya lengkap). Sebelum ini, fungsi RPC masih bisa
--     dieksekusi peran anon karena EXECUTE default Postgres untuk PUBLIC
--     tidak pernah dicabut. Setelah ini, panggilan anon ditolak PostgREST
--     (403) sebelum fungsi sempat jalan.
--     honorarium_log_audit sengaja tidak didefinisi ulang (tanpa guard,
--     non-blocking, menulis 'Anonim' bila tidak ada nama) — akses anon
--     ke sana ditutup oleh REVOKE di bawah ini.
-- ============================================================================
REVOKE EXECUTE ON FUNCTION public.honorarium_current_access() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_current_access() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_log_audit(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_log_audit(text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_save_master(jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_save_master(jsonb, jsonb, jsonb) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_save_rekap(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_save_rekap(jsonb) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_approve_kepsek(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_approve_kepsek(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_approve_yayasan(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_approve_yayasan(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_pay_bendahara(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_pay_bendahara(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric, boolean) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.honorarium_delete_tugas(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.honorarium_delete_tugas(uuid) TO authenticated;

COMMIT;

-- ============================================================================
-- VERIFIKASI (jalankan setelah migrasi; harus mengembalikan hasil di bawah)
-- ============================================================================
-- 1) Baris sampah probe sudah hilang (harus 0):
-- SELECT count(*) FROM public.honorarium_tugas_tambahan
--  WHERE periode = 'PROBE' AND nama_kegiatan = 'PROBE';
--
-- 2) Helper selalu mengembalikan tepat 1 baris, termasuk saat auth.uid()
--    NULL (di SQL Editor, auth.uid() NULL sama seperti anon) — sebelum
--    migrasi ini mengembalikan 0 baris (harus 1):
-- SELECT count(*) FROM public.honorarium_current_access();
--
-- 3) Tidak ada lagi EXECUTE untuk PUBLIC pada fungsi honorarium_*
--    (harus 0 baris):
-- SELECT grantee, privilege_type
--  FROM information_schema.routine_privileges
--  WHERE routine_schema = 'public'
--    AND routine_name LIKE 'honorarium\_%' ESCAPE '\'
--    AND grantee = 'PUBLIC';
--
-- 4) Probe anon yang sama seperti 30 Nov (POST /rest/v1/rpc/
--    honorarium_save_tugas dengan 6 arg) harus GAGAL — 403 dari PostgREST
--    (REVOKE) atau 42501 dari guard — bukan lagi HTTP 204.
--
-- 5) Alur normal tidak berubah: login sebagai Muzaini (Pengurus Utama),
--    buka halaman Honorarium, catat satu tugas tambahan — harus berhasil
--    seperti biasa.
