-- ============================================================================
-- MIGRASI: GUARD OTORISASI FAIL-CLOSED UNTUK RPC simpan_absensi
--
-- (Perbaiki lubang keamanan: simpan_absensi tanpa guard otorisasi)
-- ============================================================================
--
-- TEMUAN (30 Nov 2026, terverifikasi dari kode):
--   `public.simpan_absensi(...)` di docs/migrasi-rpc-simpan-absensi.sql
--   (PR #5) TIDAK PUNYA guard otorisasi sama sekali: fungsi langsung
--   DELETE + INSERT ke public.absensi dari parameter saja. Satu-satunya
--   pelindung adalah REVOKE EXECUTE FROM PUBLIC + GRANT TO authenticated
--   di akhir file itu — dan REVOKE terbukti TIDAK menghentikan eksekusi
--   anon di proyek ini: probe anon honorarium_log_audit 30 Nov 2026
--   ~19:29 dan ~19:39 WIB (10 menit setelah migrasi PR #31 jalan) tetap
--   jalan sampai INSERT. Jadi siapa pun yang punya anon key aplikasi
--   bisa memanggil simpan_absensi.
--
-- CAVEAT (jujur): fungsi ini BUKAN SECURITY DEFINER (plpgsql biasa),
--   jadi RLS tabel absensi tetap berlaku untuk pemanggil — anon SELECT
--   absensi terbukti [] (RLS menyala, tanpa policy anon). RLS kemungkinan
--   masih menahan tulis anon, jadi temuan ini BELUM dibuktikan dengan
--   probe langsung (probe akan menulis absensi palsu). Guard ini adalah
--   defense in depth dengan pola yang sama seperti PR #31: kalaupun RLS
--   berubah / policy longgar, fungsi tetap menolak anon dan guru lain.
--
-- PERBAIKAN (hanya guard di awal fungsi; isi DELETE/INSERT TIDAK diubah):
--   - Fungsi SENGAJA tetap bukan SECURITY DEFINER (JANGAN diubah):
--     RLS tabel absensi tetap berlaku sebagai lapisan kedua.
--   - anon (auth.uid() NULL) selalu ditolak (42501).
--   - Email login diambil dari auth.email() (klaim JWT) — BUKAN dari
--     SELECT auth.users, karena fungsi non-definer yang dipanggil
--     sebagai authenticated tidak bisa membaca tabel auth.users.
--     Peran (guru.role) dibaca dari public.guru berdasarkan email itu
--     (policy guru_select_authenticated mengizinkan SELECT ini).
--   - SMP (p_guru_email terisi): hanya guru yang email loginnya sama
--     dengan p_guru_email (case-insensitive), ATAU operator.
--     p_guru_email di alur SMP adalah guru pengampu sesi (diutamakan dari
--     jadwal; bila jadwal tidak ketemu, dari pilihan operator / email
--     login sendiri) — lihat app/absensi/page.tsx:1555.
--   - SMK (p_guru_email NULL): pengguna login harus terdaftar di tabel
--     guru (peran apa pun: guru/operator). Baris absensi SMK membawa
--     guru pengampu dari jadwal (lihat app/smk/absensi/page.tsx:1866),
--     yang bisa berbeda dari yang login (input operator / sesi
--     gabungan / koreksi tanggal), jadi email per baris TIDAK
--     dicocokkan di sini — kalau dicocokkan, simpan normal bisa gagal.
--   - Trade-off yang disadari: guru non-operator TIDAK bisa menyimpan
--     sesi yang guru pengampunya (menurut jadwal) adalah guru lain —
--     mis. guru pengganti. Untuk itu, simpan lewat operator.
--   - REVOKE EXECUTE FROM PUBLIC + GRANT TO authenticated diulangi
--     (defense in depth, seperti PR #31).
--
-- URUTAN: jalankan migrasi ini DULU di SQL Editor Supabase, BARU merge PR.
-- Tidak ada perubahan kode aplikasi, jadi TIDAK perlu `npm run build`.
-- Idempotent: CREATE OR REPLACE dan REVOKE/GRANT aman diulang.
-- ============================================================================

BEGIN;

-- ============================================================================
-- GUARD: simpan_absensi — salinan persis
-- docs/migrasi-rpc-simpan-absensi.sql (termasuk perbaikan 26 Nov 2026:
-- tanggal = p_tanggal::text dan akses kolom r.kolom), HANYA ditambah
-- guard otorisasi di awal (blok 0). DELETE/INSERT tidak diubah.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.simpan_absensi(
  p_jenjang text,
  p_kelas_id integer,
  p_siswa_ids text[],
  p_mapel_id integer,
  p_tanggal date,
  p_semester text,
  p_tahun_ajaran text,
  p_guru_email text,
  p_rows jsonb
)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  v_inserted integer := 0;
  v_uid uuid;
  v_email text;
  v_role text;
BEGIN
  -- 0) GUARD OTORISASI (fail-closed).
  --    Anon ditolak; SMP: hanya guru pengampu sesi / operator;
  --    SMK: pengguna login harus terdaftar di tabel guru.
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: hanya pengguna login yang dapat menyimpan absensi'
      USING ERRCODE = '42501';
  END IF;

  v_email := lower(coalesce(auth.email(), ''));
  IF v_email = '' THEN
    RAISE EXCEPTION 'Akses ditolak: email login tidak ditemukan'
      USING ERRCODE = '42501';
  END IF;

  SELECT lower(coalesce(g.role, '')) INTO v_role
  FROM public.guru g
  WHERE lower(g.email) = v_email;

  IF p_guru_email IS NOT NULL THEN
    -- Alur SMP: p_guru_email adalah guru pengampu sesi.
    IF lower(trim(p_guru_email)) <> v_email AND coalesce(v_role, '') <> 'operator' THEN
      RAISE EXCEPTION 'Akses ditolak: hanya guru pengampu sesi atau operator yang dapat menyimpan absensi ini'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Alur SMK: p_guru_email NULL; pengguna login harus terdaftar
    -- di tabel guru (peran apa pun: guru/operator).
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Akses ditolak: pengguna login tidak terdaftar sebagai guru'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 1) Hapus absensi sesi lama. Predikatnya SAMA PERSIS dengan DELETE
  --    di kode lama (app/absensi & app/smk/absensi):
  --    - mode ALL (p_kelas_id NULL): berdasarkan daftar siswa
  --    - mode satu kelas: berdasarkan kelas_id
  --    - SMP: jenjang SMP atau NULL; SMK: jenjang SMK
  --    - guru_email hanya difilter kalau diisi (SMP); SMK kirim NULL.
  IF p_kelas_id IS NULL THEN
    DELETE FROM public.absensi
    WHERE siswa_id = ANY(p_siswa_ids)
      AND mapel_id = p_mapel_id
      AND tanggal = p_tanggal::text
      AND semester = p_semester
      AND tahun_ajaran = p_tahun_ajaran
      AND (p_guru_email IS NULL OR guru_email = p_guru_email)
      AND (
        (p_jenjang = 'SMK' AND jenjang = 'SMK')
        OR (p_jenjang = 'SMP' AND (jenjang = 'SMP' OR jenjang IS NULL))
      );
  ELSE
    DELETE FROM public.absensi
    WHERE kelas_id = p_kelas_id
      AND mapel_id = p_mapel_id
      AND tanggal = p_tanggal::text
      AND semester = p_semester
      AND tahun_ajaran = p_tahun_ajaran
      AND (p_guru_email IS NULL OR guru_email = p_guru_email)
      AND (
        (p_jenjang = 'SMK' AND jenjang = 'SMK')
        OR (p_jenjang = 'SMP' AND (jenjang = 'SMP' OR jenjang IS NULL))
      );
  END IF;

  -- 2) Simpan baris baru. Kalau ada satu baris yang gagal, SELURUH
  --    fungsi gagal dan DELETE di atas ikut dibatalkan (rollback) —
  --    absensi lama tetap utuh.
  INSERT INTO public.absensi (
    tanggal, jam_ke, jam_ke_num, kelas_id, mapel_id, siswa_id,
    kelas, mapel, nama_siswa, nisn, status,
    semester, tahun_ajaran, guru_email, jenjang
  )
  SELECT
    r.tanggal,
    r.jam_ke,
    r.jam_ke_num::integer,
    r.kelas_id::integer,
    r.mapel_id::integer,
    r.siswa_id,
    r.kelas,
    r.mapel,
    r.nama_siswa,
    r.nisn,
    r.status,
    r.semester,
    r.tahun_ajaran,
    r.guru_email,
    r.jenjang
  FROM jsonb_to_recordset(p_rows) AS r (
    tanggal text, jam_ke text, jam_ke_num text, kelas_id text,
    mapel_id text, siswa_id text, kelas text, mapel text,
    nama_siswa text, nisn text, status text, semester text,
    tahun_ajaran text, guru_email text, jenjang text
  );

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- Hanya pengguna login yang boleh memanggil fungsi ini.
REVOKE EXECUTE ON FUNCTION public.simpan_absensi(text, integer, text[], integer, date, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.simpan_absensi(text, integer, text[], integer, date, text, text, text, jsonb) TO authenticated;

COMMIT;

-- ============================================================================
-- VERIFIKASI (jalankan setelah migrasi, di luar transaksi):
-- ============================================================================
-- 1) Probe anon (tanpa JWT, hanya anon key) HARUS GAGAL dengan 42501,
--    bukan mengembalikan 0. Contoh (POST /rest/v1/rpc/simpan_absensi):
--      {"p_jenjang":"SMP","p_kelas_id":null,"p_siswa_ids":[],
--       "p_mapel_id":999999,"p_tanggal":"2026-11-30",
--       "p_semester":"Ganjil","p_tahun_ajaran":"2026/2027",
--       "p_guru_email":"bukan-guru@contoh.id","p_rows":[]}
--    Harus mengembalikan 401 {"code":"42501","message":"Akses ditolak:
--    hanya pengguna login yang dapat menyimpan absensi"} — dan TIDAK
--    menulis baris apa pun (guard berjalan sebelum DELETE/INSERT).
-- 2) Alur normal tidak berubah: login sebagai guru, buka halaman
--    Absensi SMP / SMK, simpan absensi seperti biasa — harus berhasil.
-- 3) Operator simpan untuk guru lain (pilih guru di dropdown operator)
--    — harus berhasil.
-- 4) Tanda tangan fungsi tidak berubah:
--    SELECT proname, pg_get_function_arguments(oid) FROM pg_proc
--    WHERE proname = 'simpan_absensi';
-- ============================================================================
