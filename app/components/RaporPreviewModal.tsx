'use client'

import { useRef, useState } from 'react'
import { FileEdit, X, Printer, Sparkles, Pencil, Save } from 'lucide-react'
import { createClient } from '@supabase/supabase-js'
import {
  generateAiCapaianRapor,
  getPredikatRapor,
  getDeskripsiEkskulByPredikat,
  RaporMapelContextItem,
} from '../utils/raporBuilder'

// Client Supabase (pola yang sama seperti halaman nilai): dipakai untuk
// menyimpan nilai_akhir dari live editor ke tabel `nilai`.
const getSupabaseUrl = () =>
  (process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kvrulbdvgxfrtmznpjnm.supabase.co')
    .replace(/['"]/g, '')
    .trim()
const getSupabaseAnonKey = () =>
  (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder').replace(/['"]/g, '').trim()
const supabase = createClient(getSupabaseUrl(), getSupabaseAnonKey())

export interface RaporPreviewMeta {
  namaSiswa: string
  // Diisi dari halaman laporan saat pratinjau dibuka — dibutuhkan tombol
  // "Simpan Nilai" untuk upsert ke tabel `nilai`. Opsional supaya pratinjau
  // tetap bisa dibuka; bila tidak ada, tombol Simpan menampilkan alert.
  siswaId?: number
  kelasId?: number | null
  tahunAjaran?: string
  kelasStr: string
  unit: 'SMP' | 'SMK'
  faseKurikulum: string
  mapelContexts: RaporMapelContextItem[]
  ekskulContexts?: { id: number | null; nama: string }[]
}

interface RaporPreviewModalProps {
  isOpen: boolean
  isDarkMode: boolean
  htmlContent: string
  meta: RaporPreviewMeta | null
  selectedSemester: 'Ganjil' | 'Genap'
  onClose: () => void
  onPrintHtml: (titleText: string, innerHtml: string) => void
  onDownloadWordHtml: (filename: string, innerHtml: string) => void
}

export default function RaporPreviewModal({
  isOpen,
  isDarkMode,
  htmlContent,
  meta,
  selectedSemester,
  onClose,
  onPrintHtml,
  onDownloadWordHtml,
}: RaporPreviewModalProps) {
  const raporPreviewRef = useRef<HTMLDivElement>(null)
  const [isGeneratingAi, setIsGeneratingAi] = useState(false)
  const [aiStatusMsg, setAiStatusMsg] = useState('')
  const [isSavingNilai, setIsSavingNilai] = useState(false)
  const [saveStatusMsg, setSaveStatusMsg] = useState('')

  if (!isOpen) return null

  // Sinkronkan nilai & predikat dengan angka yang sedang tampil di layar.
  // Guru mengetik nilai langsung di tabel LIVE EDITOR (contentEditable) — angka
  // itu tidak masuk database, jadi `meta.mapelContexts` (dibangun dari database
  // saat rapor dibuat) masih berisi nilai lama/null. Helper ini membaca ulang
  // nilai dari DOM per baris akademik (kolom: No | Mapel | KKM | Nilai Akhir |
  // Predikat | Capaian), menghitung ulang predikatnya dengan getPredikatRapor
  // yang sama dengan builder, dan mengembalikan peta nilai-per-mapel (kunci id
  // dan nama mapel) untuk dikirim ke AI. Baris tanpa nilai valid ('-', kosong,
  // atau bukan angka) dilewati — predikat & konteksnya dibiarkan apa adanya.
  const syncNilaiDanPredikatDariLayar = (): Map<string, number> => {
    const nilaiLayar = new Map<string, number>()
    if (!meta || !raporPreviewRef.current) return nilaiLayar

    const descCells = raporPreviewRef.current.querySelectorAll<HTMLElement>(
      '[data-mapel-desc-id]'
    )
    descCells.forEach((cell: HTMLElement) => {
      const row = cell.closest('tr')
      if (!row) return
      const tds = row.querySelectorAll('td')
      // Kelas 8/9 tanpa kolom KKM & Predikat: Nilai di kolom 3 (indeks 2).
      // Format lain: No|Mapel|KKM|Nilai|Predikat|Capaian (indeks 3 & 4).
      const tanpaKkmPredikat = tds.length <= 4
      const nilaiCell = tanpaKkmPredikat ? tds[2] : tds[3]
      const predikatCell = tanpaKkmPredikat ? null : tds[4]
      if (!nilaiCell) return

      const raw = (nilaiCell.textContent || '').trim().replace(',', '.')
      if (raw === '' || raw === '-') return
      const nilai = parseFloat(raw)
      if (!Number.isFinite(nilai)) return

      // Samakan dengan builder: nilaiAkhir dibulatkan ke bilangan bulat.
      const nilaiBulat = Math.round(nilai)
      const predObj = getPredikatRapor(
        nilaiBulat,
        cell.getAttribute('data-mapel-desc-name') || ''
      )
      if (predikatCell) predikatCell.textContent = `${predObj.huruf} (${predObj.keterangan})`

      const mId = cell.getAttribute('data-mapel-desc-id') || ''
      const mName = cell.getAttribute('data-mapel-desc-name') || ''
      if (mId) nilaiLayar.set(mId, nilaiBulat)
      if (mName) nilaiLayar.set(mName, nilaiBulat)
    })

    return nilaiLayar
  }


  const handleEkskulPredikatBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const cell = target.closest?.('[data-ekskul-predikat]') as HTMLElement | null
    const nama = cell?.getAttribute('data-ekskul-predikat')
    if (!nama || !raporPreviewRef.current) return
    const huruf = (cell?.textContent || '').trim().toUpperCase().charAt(0)
    const desc = raporPreviewRef.current.querySelector<HTMLElement>(`[data-ekskul-desc="${nama}"]`)
    if (desc) desc.textContent = getDeskripsiEkskulByPredikat(nama, huruf)
    const keterangan: Record<string, string> = { A: 'Sangat Baik', B: 'Baik', C: 'Cukup Baik', D: 'Perlu Bimbingan' }
    if (keterangan[huruf] && cell) cell.textContent = `${huruf} (${keterangan[huruf]})`
  }

  const handleGenerateAiDescriptions = async () => {
    if (!meta || !raporPreviewRef.current) return
    if (!meta.mapelContexts || meta.mapelContexts.length === 0) {
      alert('Daftar mata pelajaran tidak ditemukan pada rapor ini.')
      return
    }

    setIsGeneratingAi(true)
    setAiStatusMsg('Menyusun deskripsi AI...')
    try {
      // Baca dulu angka yang sedang tampil di layar (hasil edit guru) —
      // predikat di layar ikut dihitung ulang di dalam helper ini — lalu
      // kirim konteks yang sudah disinkron ke AI, bukan konteks mentah
      // dari database.
      const nilaiLayar = syncNilaiDanPredikatDariLayar()
      const mapelContexts = (meta.mapelContexts || []).map((m) => {
        const nilaiBaru =
          nilaiLayar.get(String(m.id)) ?? nilaiLayar.get(m.nama)
        return nilaiBaru !== undefined ? { ...m, nilaiAkhir: nilaiBaru } : m
      })

      const descriptions = await generateAiCapaianRapor({
        namaSiswa: meta.namaSiswa,
        unit: meta.unit,
        faseKelas: `${meta.kelasStr} / Fase ${meta.faseKurikulum}`,
        mapelContexts,
      })

      const cells = raporPreviewRef.current.querySelectorAll<HTMLElement>(
        '[data-mapel-desc-id]'
      )
      let updatedCount = 0

      cells.forEach((cell) => {
        const mId = cell.getAttribute('data-mapel-desc-id') || ''
        const mName = cell.getAttribute('data-mapel-desc-name') || ''
        const newText = descriptions[mId] || descriptions[mName]
        if (newText) {
          cell.textContent = newText
          updatedCount++
        }
      })


      // Ekstrakurikuler memakai predikat huruf A/B/C/D, bukan nilai angka:
      // isi keterangannya dari template khusus Qiro'ah/Pramuka.
      raporPreviewRef.current
        .querySelectorAll<HTMLElement>('[data-ekskul-predikat]')
        .forEach((cell) => {
          const nama = cell.getAttribute('data-ekskul-predikat') || ''
          const huruf = (cell.textContent || '').trim().toUpperCase().charAt(0)
          const desc = raporPreviewRef.current?.querySelector<HTMLElement>(
            `[data-ekskul-desc="${nama}"]`
          )
          if (desc) desc.textContent = getDeskripsiEkskulByPredikat(nama, huruf)
          const keterangan: Record<string, string> = {
            A: 'Sangat Baik',
            B: 'Baik',
            C: 'Cukup Baik',
            D: 'Perlu Bimbingan',
          }
          if (keterangan[huruf]) cell.textContent = `${huruf} (${keterangan[huruf]})`
        })

      setAiStatusMsg(`✅ ${updatedCount} capaian diperbarui!`)
      setTimeout(() => setAiStatusMsg(''), 4000)
    } catch (err: any) {
      console.error('Error generating AI rapor descriptions:', err)
      alert(`Gagal mengisi capaian kompetensi AI: ${err.message || 'Terjadi kesalahan'}`)
      setAiStatusMsg('')
    } finally {
      setIsGeneratingAi(false)
    }
  }

  // Simpan nilai yang diketik guru di live editor ke tabel `nilai`
  // (kolom nilai_akhir). Tanpa ini, nilai hanya menempel di layar dan hilang
  // saat modal ditutup. Upsert memakai kunci konflik yang sama dengan halaman
  // nilai (siswa_id, mapel_id, semester, tahun_ajaran) — baris yang sudah ada
  // diperbarui, bukan digandakan. Hanya nilai_akhir yang disimpan: predikat
  // diturunkan otomatis dari nilai saat rapor dibangun lagi, dan teks capaian
  // dibuat ulang oleh tombol AI dari nilai tersimpan. Kolom nilai_tugas /
  // nilai_uts / nilai_uas yang sudah ada TIDAK diubah (upsert hanya menyentuh
  // kolom yang dikirim).
  const handleSimpanNilai = async () => {
    if (!meta || !raporPreviewRef.current) return

    const siswaId = meta.siswaId
    const tahunAjaran = meta.tahunAjaran
    if (!siswaId || !tahunAjaran || !selectedSemester) {
      alert(
        'Data siswa / semester / tahun ajaran tidak lengkap — tutup pratinjau ini lalu buka lagi dari tab Rapor.'
      )
      return
    }

    // Baca dulu angka yang sedang tampil di layar (helper PR #28 juga
    // menghitung ulang predikat di layar).
    const nilaiLayar = syncNilaiDanPredikatDariLayar()

    // Satu baris per mapel akademik yang nilainya valid di layar.
    const rowsToUpsert = (meta.mapelContexts || [])
      .map((m) => {
        const nilaiBaru =
          nilaiLayar.get(String(m.id)) ?? nilaiLayar.get(m.nama)
        if (nilaiBaru === undefined) return null
        return {
          siswa_id: siswaId,
          ...(meta.kelasId ? { kelas_id: meta.kelasId } : {}),
          mapel_id: m.id,
          mata_pelajaran: m.nama,
          nilai_akhir: nilaiBaru,
          semester: selectedSemester,
          tahun_ajaran: tahunAjaran,
          jenjang: meta.unit,
        }
      })
      .filter((r): r is NonNullable<typeof r> => r !== null)

    // Predikat huruf pembiasaan & ekstrakurikuler disimpan sebagai
    // nilai_akhir representatif (A=90, B=82, C=76, D=70) pada mapel
    // Qiro'ah/Pramuka/Shalat, supaya rapor berikutnya membaca predikat
    // yang sama. Qiro'ah pembiasaan & ekskul memakai baris yang sama.
    const nilaiDariPredikat: Record<string, number> = { A: 90, B: 82, C: 76, D: 70 }
    const predikatEkskul = new Map<string, number>()
    raporPreviewRef.current
      .querySelectorAll<HTMLElement>('[data-ekskul-predikat]')
      .forEach((cell) => {
        const namaRaw = cell.getAttribute('data-ekskul-predikat') || ''
        const nama = namaRaw.replace(/ PEMBIASAAN$/i, '').trim()
        const huruf = (cell.textContent || '').trim().toUpperCase().charAt(0)
        if (nama && nilaiDariPredikat[huruf]) predikatEkskul.set(nama, nilaiDariPredikat[huruf])
      })

    if (rowsToUpsert.length === 0 && predikatEkskul.size === 0) {
      alert('Tidak ada nilai valid di layar untuk disimpan. Isi dulu kolom Nilai di tabel rapor.')
      return
    }

    setIsSavingNilai(true)
    setSaveStatusMsg('Menyimpan nilai...')
    try {
      // Email guru pencatat (seperti halaman nilai) — bila sesi tidak
      // terbaca, nilai tetap disimpan tanpa guru_email.
      const {
        data: { user },
      } = await supabase.auth.getUser()
      const guruEmail = user?.email?.trim().toLowerCase() || ''
      const ekskulRows: any[] = []
      for (const [nama, nilaiAkhir] of predikatEkskul.entries()) {
        let ctx = (meta.ekskulContexts || []).find(
          (m) => m.nama.trim().toUpperCase() === nama.toUpperCase()
        )
        let mapelId = ctx?.id ?? null
        if (!mapelId) {
          const { data: existing } = await supabase
            .from('mapel')
            .select('id')
            .eq('nama_mapel', nama)
            .eq('jenjang', meta.unit)
            .maybeSingle()
          mapelId = existing?.id ?? null
        }
        if (!mapelId) {
          const { data: inserted, error: insertError } = await supabase
            .from('mapel')
            .insert({
              nama_mapel: nama,
              kode_mapel: 'SHALAT',
              kelompok: 'Pembiasaan Keagamaan',
              tingkat: 'Semua Tingkat',
              jenjang: meta.unit,
              semester: 'Ganjil & Genap',
              urutan: 99,
            })
            .select('id')
            .single()
          if (insertError) throw insertError
          mapelId = inserted.id
        }
        ekskulRows.push({
          siswa_id: siswaId,
          ...(meta.kelasId ? { kelas_id: meta.kelasId } : {}),
          mapel_id: mapelId,
          mata_pelajaran: nama,
          nilai_akhir: nilaiAkhir,
          semester: selectedSemester,
          tahun_ajaran: tahunAjaran,
          jenjang: meta.unit,
        })
      }

      const semuaRows = [...rowsToUpsert, ...ekskulRows]
      const rows = guruEmail
        ? semuaRows.map((r) => ({ ...r, guru_email: guruEmail }))
        : semuaRows

      const { error } = await supabase
        .from('nilai')
        .upsert(rows, { onConflict: 'siswa_id,mapel_id,semester,tahun_ajaran' })

      if (error) throw error

      const absensiUpdate: Record<string, number> = {}
      raporPreviewRef.current.querySelectorAll<HTMLElement>('[data-absensi]').forEach((el) => {
        const key = el.getAttribute('data-absensi') || ''
        const val = parseInt((el.textContent || '').trim(), 10)
        if (key && Number.isFinite(val)) absensiUpdate[key] = val
      })
      if (Object.keys(absensiUpdate).length > 0) {
        const { error: absError } = await supabase.from('siswa').update(absensiUpdate).eq('id', siswaId)
        if (absError) throw absError
      }

      setSaveStatusMsg(`✅ ${rows.length} nilai tersimpan! Sakit ${absensiUpdate.rapor_sakit ?? '-'} Izin ${absensiUpdate.rapor_izin ?? '-'}`)
    } catch (err: any) {
      console.error('Error menyimpan nilai rapor:', err)
      setSaveStatusMsg(`❌ Gagal menyimpan nilai: ${err.message || 'Terjadi kesalahan'}`)
    } finally {
      setIsSavingNilai(false)
    }
  }

  const handlePrintClick = () => {
    // Hitung ulang predikat dari nilai yang tampil di layar sebelum mencetak.
    syncNilaiDanPredikatDariLayar()
    const editedHtml = raporPreviewRef.current
      ? raporPreviewRef.current.innerHTML
      : htmlContent
    const titleText = meta
      ? `RAPOR_${meta.unit}_${meta.namaSiswa.toUpperCase()}`
      : 'RAPOR_PESERTA_DIDIK'
    onPrintHtml(titleText, editedHtml)
  }

  const handleDownloadWordClick = () => {
    // Hitung ulang predikat dari nilai yang tampil di layar sebelum mengunduh.
    syncNilaiDanPredikatDariLayar()
    const editedHtml = raporPreviewRef.current
      ? raporPreviewRef.current.innerHTML
      : htmlContent
    const safeName = (meta?.namaSiswa || 'Siswa').replace(/[^a-zA-Z0-9]/g, '_')
    const safeKelas = (meta?.kelasStr || '').replace(/\s+/g, '')
    onDownloadWordHtml(
      `Rapor_${meta?.unit || 'SMP'}_${safeName}_${safeKelas}_${selectedSemester}`,
      editedHtml
    )
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 print:hidden">
      <div
        className={`w-full max-w-5xl h-[92vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${
          isDarkMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-slate-100 border-slate-300 text-slate-900'
        }`}
      >
        {/* Header Modal Editor */}
        <div
          className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isDarkMode ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-300'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-black">
                LIVE EDITOR RAPOR ({meta?.unit || 'SMP'})
              </span>
              <h3 className="font-extrabold text-sm">
                {meta?.namaSiswa.toUpperCase()} — Kelas {meta?.kelasStr}
              </h3>
              {aiStatusMsg && (
                <span className="text-[11px] font-extrabold text-emerald-500">
                  {aiStatusMsg}
                </span>
              )}
              {saveStatusMsg && (
                <span className="text-[11px] font-extrabold text-emerald-500">
                  {saveStatusMsg}
                </span>
              )}
            </div>
            <p className="text-[11px] text-amber-500 font-bold mt-0.5">
              <Pencil className="w-3.5 h-3.5 inline-block align-middle" /> Klik langsung pada teks mana saja di dalam kertas rapor untuk mengedit manual,
              atau gunakan tombol AI untuk mengisi capaian kompetensi otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateAiDescriptions}
              disabled={isGeneratingAi}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-500 text-white font-black px-3.5 py-1.5 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isGeneratingAi
                  ? 'AI Menyusun Capaian...'
                  : 'Isi Capaian Kompetensi AI'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSimpanNilai}
              disabled={isSavingNilai}
              className="bg-teal-600 hover:bg-teal-700 disabled:bg-slate-500 text-white font-black px-3.5 py-1.5 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
            >
              <Save className="w-4 h-4" />
              <span>{isSavingNilai ? 'Menyimpan...' : 'Simpan Nilai'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrintClick}
              className="bg-amber-400 hover:bg-amber-500 text-slate-950 font-black px-3.5 py-1.5 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Cetak PDF (4 Halaman)
            </button>

            <button
              type="button"
              onClick={handleDownloadWordClick}
              className="bg-sky-600 hover:bg-sky-700 text-white font-black px-3.5 py-1.5 rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <FileEdit className="w-4 h-4" /> Unduh Word
            </button>

            <button
              type="button"
              onClick={onClose}
              className="bg-rose-600 hover:bg-rose-700 text-white font-black px-3 py-1.5 rounded-xl text-xs transition cursor-pointer"
            >
              <X className="w-4 h-4 inline-block align-middle" /> Tutup
            </button>
          </div>
        </div>

        {/* Area Kertas A4 Editable */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-500/30">
          <style>{`
            .rapor-paper-canvas {
              font-family: 'Times New Roman', Times, serif;
              color: #000;
              line-height: 1.35;
              font-size: 10pt;
            }
            .rapor-paper-canvas .cover-box {
              border: 3px double #000;
              padding: 28px 24px;
              margin-bottom: 24px;
            }
            .rapor-paper-canvas .page-section {
              position: relative;
              background: #fff;
              padding: 24px 28px;
              margin-bottom: 24px;
              box-shadow: 0 4px 16px rgba(0,0,0,0.18);
              overflow: hidden;
            }
            .rapor-paper-canvas .page-watermark {
              position: absolute;
              top: 50%;
              left: 50%;
              transform: translate(-50%, -50%);
              opacity: 0.16;
              z-index: 0;
              pointer-events: none;
            }
            .rapor-paper-canvas .page-watermark img {
              width: 360px;
              height: 360px;
              object-fit: contain;
            }
            .rapor-paper-canvas .table-identitas {
              width: 100%;
              border: none;
              border-collapse: collapse;
              margin-bottom: 10px;
              font-size: 10pt;
            }
            .rapor-paper-canvas .table-identitas td {
              border: none;
              padding: 2.5px 4px;
              vertical-align: top;
            }
            .rapor-paper-canvas .section-title {
              margin: 0 0 5px 0;
              font-size: 9.8pt;
              text-transform: uppercase;
              letter-spacing: 0.3px;
            }
            .rapor-paper-canvas .table-data {
              width: 100%;
              border-collapse: collapse;
              font-size: 9.2pt;
            }
            .rapor-paper-canvas .table-data th {
              background-color: #f1f5f9;
              border: 1px solid #000;
              padding: 5px 6px;
              font-weight: bold;
            }
            .rapor-paper-canvas .table-data td {
              border: 1px solid #000;
              padding: 4.5px 6px;
              vertical-align: middle;
            }
          `}</style>

          <div
            ref={raporPreviewRef}
            contentEditable={true}
            onBlur={handleEkskulPredikatBlur}
            suppressContentEditableWarning={true}
            className="rapor-paper-canvas max-w-[21cm] mx-auto focus:outline-none"
            dangerouslySetInnerHTML={{ __html: htmlContent }}
          />
        </div>
      </div>
    </div>
  )
}