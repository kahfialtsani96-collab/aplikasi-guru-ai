-- ============================================================================
-- MIGRASI: TAMBAH KOLOM tanpa_kbm KE honorarium_tugas_tambahan
-- ============================================================================
-- Latar belakang (keputusan Ketua, 30 Nov 2026):
--   Bila dalam sehari ada kegiatan tambahan, Ketua mencatat honor tugas
--   tambahan karena hari itu KBM tidak aktif. Masalahnya, guru/operator
--   lain tetap menginput absensi dan jurnal hari itu, sehingga waktu
--   "Tarik & Hitung Otomatis" honor KBM (JP) ikut masuk padahal hari itu
--   hari tugas tambahan.
--
--   - Kolom baru `tanpa_kbm` (boolean, default false) pada
--     honorarium_tugas_tambahan, diisi lewat centang "Hari ini tidak ada
--     KBM" pada form Catat Tugas Tambahan.
--   - Page (PR fix/tugas-tambahan-tanpa-kbm) memakai kolom ini saat
--     menghitung rincian: entri jurnal 'Terlaksana' pada tanggal yang
--     ditandai tanpa_kbm dilewati dari hitungan JP, TAPI tanggal itu
--     tetap masuk hitungan transport (hari hadir) seperti biasa.
--     Jadi yang dilewati HANYA JP, transport tetap dihitung.
--   - RPC honorarium_save_tugas dibuat overload baru dengan parameter
--     p_tanpa_kbm (default false). Fungsi lama 5-arg TETAP ADA supaya
--     kode lama tetap jalan; pemanggilan dengan 6 arg memakai overload
--     baru. Page lama (sebelum merge PR) tidak rusak.
--   - RLS tidak berubah: tulis tetap lewat RPC SECURITY DEFINER,
--     baca tetap SELECT-only untuk authenticated.
--
-- URUTAN: jalankan migrasi ini DULU di SQL Editor Supabase, BARU merge PR.
-- Kalau PR di-merge sebelum migrasi, centang "Hari ini tidak ada KBM"
-- akan gagal simpan (RPC 6-arg belum ada) — jalankan migrasi, lalu
-- refresh halaman, tidak perlu merge ulang.
-- ============================================================================

ALTER TABLE public.honorarium_tugas_tambahan
  ADD COLUMN IF NOT EXISTS tanpa_kbm boolean NOT NULL DEFAULT false;

-- ============================================================================
-- Overload baru honorarium_save_tugas (6 arg) — salinan persis fungsi lama
-- di docs/migrasi-rpc-otorisasi-honor.sql, ditambah p_tanpa_kbm.
-- Fungsi lama 5-arg sengaja TIDAK dihapus (backward-compatible).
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
  IF NOT acc.can_manage THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Pengurus Utama yang dapat mencatat tugas'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.honorarium_tugas_tambahan
    (periode, tanggal, nama_kegiatan, guru_ids, nominal, tanpa_kbm, updated_by, updated_at)
  VALUES (p_periode, p_tanggal, p_nama_kegiatan, p_guru_ids, p_nominal, coalesce(p_tanpa_kbm, false), acc.nama_txt, v_now);
END $$;

GRANT EXECUTE ON FUNCTION public.honorarium_save_tugas(text, date, text, bigint[], numeric, boolean) TO authenticated;

-- ============================================================================
-- VERIFIKASI (jalankan dan pastikan barisnya muncul)
-- ============================================================================
-- 1) Kolom tanpa_kbm ada:
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'honorarium_tugas_tambahan'
  AND column_name = 'tanpa_kbm';

-- 2) Kedua overload RPC ada (lama 5-arg + baru 6-arg):
SELECT proname, pg_get_function_arguments(oid) AS argumen
FROM pg_proc
WHERE proname = 'honorarium_save_tugas'
ORDER BY pg_get_function_arguments(oid);
