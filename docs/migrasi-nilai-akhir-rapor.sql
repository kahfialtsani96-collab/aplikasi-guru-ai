-- =============================================================================
-- MIGRASI: TAMBAH KOLOM nilai_akhir DI TABEL nilai
-- Tabel: nilai
--
-- MASALAH:
--   Live editor rapor (app/components/RaporPreviewModal.tsx) membiarkan guru
--   mengetik nilai langsung di tabel rapor, tapi nilai itu hanya menempel di
--   layar — tidak tersimpan ke database dan hilang saat modal ditutup.
--   Tombol "Simpan Nilai" (PR ini) menyimpan nilai final itu ke kolom baru
--   `nilai_akhir` supaya rapor yang dibuka lagi sudah menampilkan nilainya,
--   dan tombol AI membaca nilai tersimpan tersebut.
--
--   Kolom ini BELUM ADA di tabel nilai (hanya ada nilai_tugas, nilai_uts,
--   nilai_uas). Tanpa migrasi ini, upsert dari tombol "Simpan Nilai" akan
--   gagal (kolom tidak dikenal) dan menampilkan pesan gagal di aplikasi.
--   Nilai lama TIDAK perlu di-backfill: bila nilai_akhir kosong, builder
--   rapor tetap memakai rata-rata komponen tugas/UTS/UAS seperti sebelumnya.
--
-- CARA JALANKAN (WAJIB SEBELUM MERGE PR INI):
--   1) Jalankan file ini di Supabase Dashboard > SQL Editor, sebagai
--      pemilik database / service role. JANGAN lewat anon key dan jangan
--      lewat aplikasi — anon key tidak bisa menjalankan DDL.
--   2) Baru setelah itu merge PR ini, lalu `npm run build` di laptop
--      sebelum deploy, seperti biasa.
--   3) Perintah ini aman diulang (IF NOT EXISTS): bila kolom sudah ada,
--      tidak terjadi apa-apa.
-- =============================================================================

ALTER TABLE public.nilai
  ADD COLUMN IF NOT EXISTS nilai_akhir numeric;

-- ---------------------------------------------------------------------------
-- VERIFIKASI (jalankan setelah migrasi):
--   Kolom harus muncul dengan tipe numeric:
--     SELECT column_name, data_type
--       FROM information_schema.columns
--       WHERE table_name = 'nilai' AND column_name = 'nilai_akhir';
--   Lalu uji dari aplikasi: ketik nilai di live editor rapor, tekan
--   "Simpan Nilai", tutup pratinjau, buka lagi — nilainya harus tetap ada.
-- ---------------------------------------------------------------------------
