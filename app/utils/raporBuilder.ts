import { SupabaseClient } from '@supabase/supabase-js'
import { getKelasGradeWeight } from '@/lib/utils'

export interface RaporKelasItem {
  id: number
  nama: string
  tingkat?: string
  jenjang?: string | null
  urutan?: number | null
  wali_kelas_id?: number | null
}

export interface RaporSiswaItem {
  id: number
  nama_lengkap: string
  nis?: string
  nisn?: string
  jenis_kelamin?: string
  tempat_lahir?: string
  tanggal_lahir?: string
  agama?: string
  alamat?: string
  sekolah_asal?: string
  nama_ayah?: string
  nama_ibu?: string
  nama_wali?: string
  pekerjaan_wali?: string
  pekerjaan_ibu?: string
  pekerjaan_ayah?: string
  alamat_orang_tua?: string
  diterima_tanggal?: string
  diterima_kelas?: string
  telepon?: string
  anak_ke?: string
  status_keluarga?: string
  kelas_id?: number
  rapor_sakit?: number | null
  rapor_izin?: number | null
  rapor_alfa?: number | null
}

export interface RaporGuruInfo {
  nama: string
  nuptk: string
  jabatanLabel: string
}

export interface RaporMapelContextItem {
  id: number
  nama: string
  nilaiAkhir: number | null
  materiJurnal: string
}

export interface BuiltRaporResult {
  targetSiswa: RaporSiswaItem
  namaKelasStr: string
  unitSiswa: 'SMP' | 'SMK'
  faseKurikulum: string
  htmlRaporLengkap: string
  mapelContexts: RaporMapelContextItem[]
  ekskulContexts: { id: number | null; nama: string }[]
}

export interface BuildRaporParams {
  supabase: SupabaseClient
  targetSiswa: RaporSiswaItem
  kelasList: RaporKelasItem[]
  selectedSemester: 'Ganjil' | 'Genap'
  selectedTahunAjaran: string
  waliKelasInfo: RaporGuruInfo
  namaKepsek: string
  nipKepsek: string
  kotaTtd: string
  currentDateStr: string
  pakaiTtdKepsek: boolean
  pakaiCapKepsek: boolean
  originUrl: string
  aiDescriptions?: Record<string, string>
}

// getKelasGradeWeight kini diimpor dari @/lib/utils (sumber tunggal).
export { getKelasGradeWeight }

// Deteksi unit SMP vs SMK
export function detectUnitByKelas(
  namaKelas: string,
  jenjangDb?: string | null,
  tingkatDb?: string | null
): 'SMP' | 'SMK' {
  const j = String(jenjangDb || '').trim().toUpperCase()
  if (j === 'SMK') return 'SMK'
  if (j === 'SMP') return 'SMP'

  const w = getKelasGradeWeight(namaKelas, tingkatDb)
  if (w >= 10 && w <= 12) return 'SMK'
  if ((namaKelas || '').toUpperCase().includes('DKV')) return 'SMK'
  return 'SMP'
}

// Predikat & Capaian Kompetensi Bawaan (KKM = 75)
export function getPredikatRapor(nilai: number, namaMapel: string) {
  if (nilai >= 86) {
    return {
      huruf: 'A',
      keterangan: 'Sangat Baik',
      deskripsi: `Menunjukkan penguasaan yang sangat baik dalam memahami seluruh materi dan kompetensi dasar pada mata pelajaran ${namaMapel}.`,
    }
  }
  if (nilai >= 79) {
    return {
      huruf: 'B',
      keterangan: 'Baik',
      deskripsi: `Menunjukkan penguasaan yang baik dalam memahami sebagian besar materi dan kompetensi dasar pada mata pelajaran ${namaMapel}.`,
    }
  }
  if (nilai >= 75) {
    return {
      huruf: 'C',
      keterangan: 'Cukup Baik',
      deskripsi: `Menunjukkan penguasaan yang cukup baik dalam memahami kompetensi dasar esensial pada mata pelajaran ${namaMapel}, perlu peningkatan dalam penerapannya.`,
    }
  }
  return {
    huruf: 'D',
    keterangan: 'Perlu Bimbingan',
    deskripsi: `Perlu bimbingan lebih lanjut dalam memahami kompetensi dasar esensial pada mata pelajaran ${namaMapel}.`,
  }
}

// Template deskripsi tetap per mapel per rentang ABCD (Ketua, 14 Des 2026).
// Menggantikan generate AI yang berubah-ubah, kalimat terpotong, dan
// deskripsi tidak sesuai mapel (tes 3 putaran: 9/39 terpotong).
type RentangDeskripsi = 'A' | 'B' | 'C' | 'D'
const TEMPLATE_DESKRIPSI: { kata: string[]; teks: Record<RentangDeskripsi, string> }[] = [
  { kata: ['AGAMA', 'PAI'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami ajaran Islam, nilai-nilai moral, serta menerapkan akhlak mulia dalam kehidupan sehari-hari.', B: 'Menunjukkan penguasaan yang baik dalam memahami ajaran Islam dan nilai-nilai moral serta menerapkannya dalam kehidupan sehari-hari.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami ajaran Islam dan nilai-nilai moral, perlu peningkatan dalam menerapkannya secara konsisten.', D: 'Perlu bimbingan lebih lanjut dalam memahami ajaran Islam dan nilai-nilai moral serta menerapkannya dalam kehidupan sehari-hari.' } },
  { kata: ['PPKN', 'PKN', 'PANCASILA'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami Pancasila, hak dan kewajiban warga negara, serta demokrasi dalam kehidupan bermasyarakat.', B: 'Menunjukkan penguasaan yang baik dalam memahami Pancasila serta hak dan kewajiban warga negara dalam kehidupan bermasyarakat.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami Pancasila serta hak dan kewajiban warga negara, perlu peningkatan dalam menganalisis kasusnya.', D: 'Perlu bimbingan lebih lanjut dalam memahami Pancasila serta hak dan kewajiban warga negara.' } },
  { kata: ['BAHASA INDONESIA'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami teks bacaan, menulis teks dengan struktur yang tepat, serta berkomunikasi secara efektif.', B: 'Menunjukkan penguasaan yang baik dalam memahami teks bacaan dan menulis teks dengan struktur yang tepat.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami teks bacaan dan menulis teks, perlu peningkatan dalam ketepatan struktur dan kaidah bahasa.', D: 'Perlu bimbingan lebih lanjut dalam memahami teks bacaan dan menulis teks dengan struktur yang tepat.' } },
  { kata: ['MATEMATIKA'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam konsep aljabar, fungsi, dan geometri serta menerapkannya dalam pemecahan masalah.', B: 'Menunjukkan penguasaan yang baik dalam konsep aljabar dan fungsi serta menerapkannya dalam pemecahan masalah.', C: 'Menunjukkan penguasaan yang cukup baik dalam konsep aljabar dan fungsi, perlu peningkatan dalam ketelitian pemecahan masalah.', D: 'Perlu bimbingan lebih lanjut dalam konsep aljabar dan fungsi serta penerapannya dalam pemecahan masalah.' } },
  { kata: ['SEJARAH'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami peristiwa sejarah, menganalisis sebab-akibat, serta mengaitkannya dengan kehidupan masa kini.', B: 'Menunjukkan penguasaan yang baik dalam memahami peristiwa sejarah dan menganalisis sebab-akibatnya.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami peristiwa sejarah, perlu peningkatan dalam menganalisis sebab-akibatnya.', D: 'Perlu bimbingan lebih lanjut dalam memahami peristiwa sejarah dan sebab-akibatnya.' } },
  { kata: ['BAHASA INGGRIS'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam menyimak, berbicara, membaca, dan menulis bahasa Inggris dengan kosakata dan tata bahasa yang tepat.', B: 'Menunjukkan penguasaan yang baik dalam menyimak, berbicara, membaca, dan menulis bahasa Inggris.', C: 'Menunjukkan penguasaan yang cukup baik dalam menyimak, membaca, dan menulis bahasa Inggris, perlu peningkatan dalam berbicara dan penguasaan kosakata.', D: 'Perlu bimbingan lebih lanjut dalam menyimak, berbicara, membaca, dan menulis bahasa Inggris.' } },
  { kata: ['INFORMATIKA'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam berpikir komputasional, merancang algoritma, dan memecahkan masalah dengan teknologi secara kreatif.', B: 'Menunjukkan penguasaan yang baik dalam berpikir komputasional dan merancang algoritma untuk memecahkan masalah.', C: 'Menunjukkan penguasaan yang cukup baik dalam berpikir komputasional dan algoritma dasar, perlu peningkatan dalam penerapannya memecahkan masalah.', D: 'Perlu bimbingan lebih lanjut dalam berpikir komputasional dan algoritma dasar.' } },
  { kata: ['KEWIRAUSAHAAN'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam merencanakan, melaksanakan, dan mengevaluasi proyek kewirausahaan dengan ide yang inovatif.', B: 'Menunjukkan penguasaan yang baik dalam merencanakan dan melaksanakan proyek kewirausahaan.', C: 'Menunjukkan penguasaan yang cukup baik dalam merencanakan proyek kewirausahaan, perlu peningkatan dalam pelaksanaan dan evaluasinya.', D: 'Perlu bimbingan lebih lanjut dalam merencanakan dan melaksanakan proyek kewirausahaan.' } },
  { kata: ['SENI', 'SBK'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam teknik seni, memahami nilai budaya, dan menciptakan karya kreatif yang estetis.', B: 'Menunjukkan penguasaan yang baik dalam teknik seni dan menciptakan karya kreatif yang mencerminkan nilai budaya.', C: 'Menunjukkan penguasaan yang cukup baik dalam teknik seni dan menciptakan karya kreatif, perlu peningkatan dalam kerapian dan estetika karya.', D: 'Perlu bimbingan lebih lanjut dalam teknik seni dan menciptakan karya kreatif.' } },
  { kata: ['PJOK', 'PENDIDIKAN JASMANI'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam keterampilan gerak, kebugaran jasmani, dan sikap sportivitas dalam kegiatan olahraga.', B: 'Menunjukkan penguasaan yang baik dalam keterampilan gerak dan kebugaran jasmani dalam kegiatan olahraga.', C: 'Menunjukkan penguasaan yang cukup baik dalam keterampilan gerak dan kebugaran jasmani, perlu peningkatan dalam teknik dan konsistensi latihan.', D: 'Perlu bimbingan lebih lanjut dalam keterampilan gerak dan kebugaran jasmani.' } },
  { kata: ['DKV', 'DESAIN KOMUNIKASI VISUAL'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam prinsip desain visual, komposisi, dan teori warna serta menghasilkan karya grafis yang berkualitas.', B: 'Menunjukkan penguasaan yang baik dalam prinsip desain visual dan komposisi serta menghasilkan karya grafis yang estetis.', C: 'Menunjukkan penguasaan yang cukup baik dalam prinsip desain visual dan komposisi, perlu peningkatan dalam kerapian dan kualitas karya grafis.', D: 'Perlu bimbingan lebih lanjut dalam prinsip desain visual dan komposisi karya grafis.' } },
  { kata: ['BAHASA LAMPUNG', 'AKSARA LAMPUNG'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam kosakata, tata bahasa, dan aksara Lampung serta berkomunikasi dalam konteks budaya.', B: 'Menunjukkan penguasaan yang baik dalam kosakata dan tata bahasa Lampung serta berkomunikasi secara lisan dan tulisan.', C: 'Menunjukkan penguasaan yang cukup baik dalam kosakata dan tata bahasa Lampung, perlu peningkatan dalam kelancaran berkomunikasi.', D: 'Perlu bimbingan lebih lanjut dalam kosakata, tata bahasa, dan aksara Lampung.' } },
  { kata: ['IPA', 'ILMU PENGETAHUAN ALAM'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam konsep sains dan penyelidikan ilmiah serta menerapkannya dalam kehidupan sehari-hari.', B: 'Menunjukkan penguasaan yang baik dalam konsep sains dan penyelidikan ilmiah.', C: 'Menunjukkan penguasaan yang cukup baik dalam konsep sains dasar, perlu peningkatan dalam penyelidikan dan penerapannya.', D: 'Perlu bimbingan lebih lanjut dalam konsep sains dasar dan penyelidikan ilmiah.' } },
  { kata: ['IPS', 'ILMU PENGETAHUAN SOSIAL'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami kehidupan sosial, lingkungan, dan keberagaman masyarakat secara mendalam.', B: 'Menunjukkan penguasaan yang baik dalam memahami kehidupan sosial dan lingkungan masyarakat.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami kehidupan sosial dan lingkungan, perlu peningkatan dalam menganalisisnya.', D: 'Perlu bimbingan lebih lanjut dalam memahami kehidupan sosial dan lingkungan masyarakat.' } },
  { kata: ['BAHASA ARAB'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam menyimak, berbicara, membaca, dan menulis bahasa Arab dengan tepat.', B: 'Menunjukkan penguasaan yang baik dalam menyimak, berbicara, membaca, dan menulis bahasa Arab.', C: 'Menunjukkan penguasaan yang cukup baik dalam menyimak, membaca, dan menulis bahasa Arab, perlu peningkatan dalam berbicara dan kosakata.', D: 'Perlu bimbingan lebih lanjut dalam menyimak, berbicara, membaca, dan menulis bahasa Arab.' } },
  { kata: ['ANTI KORUPSI'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam memahami konsep korupsi serta menunjukkan sikap jujur dan berintegritas secara konsisten.', B: 'Menunjukkan penguasaan yang baik dalam memahami konsep korupsi dan menunjukkan sikap jujur serta berintegritas.', C: 'Menunjukkan penguasaan yang cukup baik dalam memahami konsep korupsi, perlu peningkatan dalam menerapkan tindakan pencegahannya.', D: 'Perlu bimbingan lebih lanjut dalam memahami konsep korupsi dan sikap antikorupsi.' } },
  { kata: ['PERTANIAN'], teks: { A: 'Menunjukkan penguasaan yang sangat baik dalam budidaya tanaman dan perawatan lingkungan pertanian secara terampil.', B: 'Menunjukkan penguasaan yang baik dalam budidaya tanaman dan perawatan lingkungan pertanian.', C: 'Menunjukkan penguasaan yang cukup baik dalam budidaya tanaman dasar, perlu peningkatan dalam perawatan dan ketelitiannya.', D: 'Perlu bimbingan lebih lanjut dalam budidaya tanaman dasar.' } },
  { kata: ['QIRO'], teks: { A: 'Menunjukkan kemampuan yang sangat baik dalam membaca Al-Qur\'an dengan tartil, menerapkan kaidah tajwid, serta menjaga adab dan kedisiplinan dalam kegiatan Qiro\'ah.', B: 'Menunjukkan kemampuan yang baik dalam membaca Al-Qur\'an dengan tartil dan menerapkan kaidah tajwid serta disiplin mengikuti kegiatan Qiro\'ah.', C: 'Menunjukkan kemampuan yang cukup baik dalam membaca Al-Qur\'an, perlu peningkatan dalam ketepatan tajwid, kelancaran bacaan, dan konsistensi mengikuti kegiatan Qiro\'ah.', D: 'Perlu bimbingan lebih lanjut dalam membaca Al-Qur\'an, ketepatan tajwid, dan kedisiplinan mengikuti kegiatan Qiro\'ah.' } },
  { kata: ['PRAMUKA'], teks: { A: 'Menunjukkan kedisiplinan, kemandirian, tanggung jawab, dan kepemimpinan yang sangat baik serta aktif bekerja sama dalam kegiatan Pramuka.', B: 'Menunjukkan kedisiplinan, kemandirian, dan tanggung jawab yang baik serta aktif bekerja sama dalam kegiatan Pramuka.', C: 'Menunjukkan kedisiplinan dan tanggung jawab yang cukup baik dalam kegiatan Pramuka, perlu peningkatan dalam kemandirian, kepemimpinan, dan kerja sama.', D: 'Perlu bimbingan lebih lanjut dalam kedisiplinan, kemandirian, tanggung jawab, dan kerja sama pada kegiatan Pramuka.' } },
  { kata: ['SHALAT', 'ADAB ISLAMI'], teks: { A: 'Menunjukkan pembiasaan yang sangat baik dalam shalat berjamaah, berakhlak santun kepada guru, menghormati sesama teman, serta menjaga adab Islami secara konsisten.', B: 'Menunjukkan pembiasaan yang baik dalam shalat berjamaah, berakhlak santun kepada guru, dan menghormati sesama teman.', C: 'Menunjukkan pembiasaan yang cukup baik dalam shalat berjamaah dan adab Islami, perlu peningkatan dalam kedisiplinan dan konsistensi melaksanakannya.', D: 'Perlu bimbingan lebih lanjut dalam membiasakan shalat berjamaah, kedisiplinan, dan adab Islami.' } },
]

export function getDeskripsiEkskulByPredikat(nama: string, predikat: string): string {
  const huruf = predikat.trim().toUpperCase().charAt(0) as RentangDeskripsi
  if (!['A', 'B', 'C', 'D'].includes(huruf)) return 'Belum dinilai pada semester ini.'
  const n = nama.toUpperCase()
  const tpl = TEMPLATE_DESKRIPSI.find((t) => t.kata.some((k) => n.includes(k)))
  return tpl ? tpl.teks[huruf] : 'Belum dinilai pada semester ini.'
}

export function getDeskripsiTetapRapor(namaMapel: string, nilai: number | null): string {
  if (nilai === null || !Number.isFinite(nilai)) return 'Sedang dalam proses penilaian semester.'
  const rentang: RentangDeskripsi = nilai >= 86 ? 'A' : nilai >= 79 ? 'B' : nilai >= 75 ? 'C' : 'D'
  const n = namaMapel.toUpperCase()
  const tpl = TEMPLATE_DESKRIPSI.find((t) => t.kata.some((k) => n.includes(k)))
  if (tpl) return tpl.teks[rentang]
  return getPredikatRapor(nilai, namaMapel).deskripsi
}

// Pengaman pemotong teks AI agar tetap ringkas dan rapi di tabel A4
export function clampCapaianText(text: string, unit: 'SMP' | 'SMK'): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  const maxChars = unit === 'SMP' ? 130 : 165
  if (clean.length <= maxChars) return clean

  const sliced = clean.slice(0, maxChars)
  const lastPeriod = sliced.lastIndexOf('.')
  if (lastPeriod > maxChars * 0.6) {
    return sliced.slice(0, lastPeriod + 1)
  }
  const lastSpace = sliced.lastIndexOf(' ')
  return (lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:\-]+$/, '') + '.'
}

// Normalisasi label kelompok mata pelajaran resmi Kurikulum Merdeka
function normalizeKelompokMapel(kelompokRaw: string | null | undefined, unit: 'SMP' | 'SMK'): string {
  const k = String(kelompokRaw || '').trim()
  const upper = k.toUpperCase()

  if (unit === 'SMK') {
    if (upper.includes('KEJURUAN') || upper.includes('PRODUKTIF') || upper === 'B') {
      return 'B. Kelompok Mata Pelajaran Kejuruan'
    }
    if (
      upper.includes('MULOK') ||
      upper.includes('MUATAN LOKAL') ||
      upper.includes('KEAGAMAAN') ||
      upper.includes('PESANTREN')
    ) {
      return 'C. Muatan Lokal & Kepesantrenan'
    }
    return 'A. Kelompok Mata Pelajaran Umum'
  } else {
    if (upper.includes('MULOK') || upper.includes('MUATAN LOKAL') || upper.includes('KEAGAMAAN') || upper === 'B') {
      return 'B. Muatan Lokal & Kekhasan Pondok'
    }
    return 'A. Kelompok Mata Pelajaran Umum'
  }
}

// Helper memeriksa kecocokan tingkat mapel SMK (termasuk "Semua Tingkat")
function isMapelMatchGrade(tingkatMapel: string | null | undefined, gradeWeight: number): boolean {
  const raw = String(tingkatMapel || '').trim().toUpperCase()
  if (!raw || raw.includes('SEMUA') || raw === 'ALL' || raw === '-') return true

  const tokens = raw.split(/[,;/\-\s]+/).filter(Boolean)
  if (gradeWeight === 8) return tokens.includes('VIII') || tokens.includes('8')
  if (gradeWeight === 9) return tokens.includes('IX') || tokens.includes('9')
  if (gradeWeight === 7) return !tokens.includes('VIII') && !tokens.includes('IX')
  if (gradeWeight === 10) return tokens.includes('X') || tokens.includes('10')
  if (gradeWeight === 11) return tokens.includes('XI') || tokens.includes('11')
  if (gradeWeight === 12) return tokens.includes('XII') || tokens.includes('12')
  return true
}

// Helper memeriksa kecocokan semester mapel
function isMapelMatchSemester(semesterMapel: string | null | undefined, selectedSem: 'Ganjil' | 'Genap'): boolean {
  const raw = String(semesterMapel || '').trim().toLowerCase()
  if (!raw || raw.includes('&') || raw.includes('semua') || raw === '-') return true
  return raw === selectedSem.toLowerCase()
}


// Nama resmi mapel untuk tampilan rapor: singkatan di master data
// ditampilkan dengan nama aslinya (Ketua, 15 Des 2026).
function namaResmiMapelRapor(nama: string): string {
  const n = nama.trim().toUpperCase()
  if (n === 'PAI') return 'PENDIDIKAN AGAMA ISLAM'
  if (n === 'PPKN' || n === 'PKN') return 'PENDIDIKAN PANCASILA'
  if (n === 'PJOK' || n === 'PJOK/EKS') return 'PENDIDIKAN JASMANI, OLAHRAGA, DAN KESEHATAN'
  if (n === 'DKV') return 'DESAIN KOMUNIKASI VISUAL'
  if (n === 'IPA') return 'ILMU PENGETAHUAN ALAM'
  if (n === 'IPS') return 'ILMU PENGETAHUAN SOSIAL'
  if (n === 'SBK') return 'SENI BUDAYA DAN KETERAMPILAN'
  if (n === 'SEJARAH') return 'SEJARAH INDONESIA'
  return nama.trim()
}

// Urutan resmi mapel rapor SMK (Ketua, 13 Des 2026):
// PAI, PKN, B. Indonesia, MTK, Sejarah Indonesia, B. Inggris, Informatika,
// Kewirausahaan, SBK, PJOK, DKV, lalu Qiro'ah & Pramuka (ekskul).
function urutanRaporSmk(nama: string): number {
  const n = nama.toUpperCase()
  if (n.includes('AGAMA') || n === 'PAI') return 1
  if (n.includes('PPKN') || n.includes('PKN') || n.includes('PANCASILA')) return 2
  if (n.includes('BAHASA INDONESIA')) return 3
  if (n.includes('MATEMATIKA')) return 4
  if (n.includes('SEJARAH')) return 5
  if (n.includes('BAHASA INGGRIS')) return 6
  if (n.includes('INFORMATIKA')) return 7
  if (n.includes('KEWIRAUSAHAAN')) return 8
  if (n.includes('SENI') || n.includes('SBK')) return 9
  if (n.includes('PJOK') || n.includes('PENDIDIKAN JASMANI')) return 10
  if (n.includes('DKV') || n.includes('DESAIN KOMUNIKASI VISUAL')) return 11
  if (n.includes('LAMPUNG')) return 12
  if (n.includes('QIRO')) return 13
  if (n.includes('PRAMUKA')) return 14
  return 999
}

export async function buildRaporDocument(params: BuildRaporParams): Promise<BuiltRaporResult> {
  const {
    supabase,
    targetSiswa,
    kelasList,
    selectedSemester,
    selectedTahunAjaran,
    waliKelasInfo,
    namaKepsek,
    nipKepsek,
    kotaTtd,
    currentDateStr,
    pakaiTtdKepsek,
    pakaiCapKepsek,
    originUrl,
    aiDescriptions = {},
  } = params

  const kelasObj = kelasList.find((k) => Number(k.id) === Number(targetSiswa.kelas_id))
  let namaKelasStr = kelasObj?.nama || '-'
  let tingkatStr = kelasObj?.tingkat || ''
  let jenjangKelas = kelasObj?.jenjang || null

  if (targetSiswa.kelas_id && !kelasObj) {
    const { data: kelasSiswa } = await supabase
      .from('kelas')
      .select('nama_kelas, tingkat, jenjang')
      .eq('id', targetSiswa.kelas_id)
      .maybeSingle()
    if (kelasSiswa) {
      namaKelasStr = kelasSiswa.nama_kelas
      tingkatStr = kelasSiswa.tingkat || ''
      jenjangKelas = kelasSiswa.jenjang || null
    }
  }

  const unitSiswa: 'SMP' | 'SMK' = detectUnitByKelas(namaKelasStr, jenjangKelas, tingkatStr)
  const isSmk = unitSiswa === 'SMK'
  const gradeWeight = getKelasGradeWeight(namaKelasStr, tingkatStr)
  const faseKurikulum = !isSmk ? 'D' : gradeWeight === 10 ? 'E' : 'F'

  // Deteksi Kepala Sekolah otomatis sesuai jenjang (SMK vs SMP) dari tabel guru
  let finalNamaKepsek = namaKepsek
  let finalNipKepsek = nipKepsek

  if (isSmk) {
    const { data: kepsekSmkRow } = await supabase
      .from('guru')
      .select('nama_lengkap, NUPTK')
      .ilike('jabatan', '%Kepala Sekolah SMK%')
      .maybeSingle()

    if (kepsekSmkRow?.nama_lengkap) {
      finalNamaKepsek = kepsekSmkRow.nama_lengkap.trim()
      const nuptkRaw = String(kepsekSmkRow.NUPTK || '').trim()
      finalNipKepsek =
        nuptkRaw && nuptkRaw.toUpperCase() !== 'NULL' && nuptkRaw.toUpperCase() !== 'EMPTY'
          ? `NUPTK. ${nuptkRaw}`
          : 'NUPTK. -'
    } else {
      finalNamaKepsek = 'RIZIEQ NIZAR'
      finalNipKepsek = 'NUPTK. -'
    }
  }

  if (!isSmk && (gradeWeight === 8 || gradeWeight === 9)) {
    finalNamaKepsek = 'MUZAINI AL KAHFI'
    finalNipKepsek = 'NUPTK. 1358774675130303'
  }

  const namaSatuanPendidikan = isSmk ? 'SMK MUNA MUSTOFA' : (gradeWeight === 8 || gradeWeight === 9) ? 'MTs MUNA MUSTOFA' : 'SMP MUNA MUSTOFA'
  const namaSatuanTitle = isSmk ? 'SMK Muna Mustofa' : (gradeWeight === 8 || gradeWeight === 9) ? 'MTs Muna Mustofa' : 'SMP Muna Mustofa'
  const npsnSekolah = isSmk ? '- (Menginduk)' : '71407877'
  const alamatResmi = 'Jl. PPTQ Muna Mustofa Kecamatan Gisting Kabupaten Tanggamus'
  const sekolahAsalDefault =
    targetSiswa.sekolah_asal ||
    (!isSmk
      ? 'SD / MI ........................................'
      : 'SMP / MTs ........................................')

  // 1. Ambil seluruh master mapel
  const { data: allMapelDb } = await supabase
    .from('mapel')
    .select('id, nama_mapel, kelompok, tingkat, jenjang, semester, urutan')
    .order('urutan', { ascending: true })
    .order('nama_mapel', { ascending: true })

  const allRows = allMapelDb || []

  const filteredAcademicMapel = allRows
    .filter((m: any) => {
      const nama = String(m.nama_mapel || '').trim()
      if (!nama || /qiro|pramuka|ekstra|shalat berjamaah/i.test(nama)) return false
      // Presentasi dihapus dari rapor SMK (Ketua, 14 Des 2026)
      if (isSmk && /presentasi/i.test(nama)) return false
      // Bahasa Lampung tidak ada di jenjang SMK (Ketua, 15 Des 2026)
      if (isSmk && /bahasa lampung|aksara lampung/i.test(nama)) return false

      const mJenjang = String(m.jenjang || 'SMP').trim().toUpperCase()
      if (!isSmk) {
        if (!(mJenjang === 'SMP' || mJenjang === 'SEMUA' || mJenjang === 'SMP & SMK')) return false
        // Kelas 8 & 9 memakai susunan mapel khusus (Ketua, 15 Des 2026):
        // hanya baris bertingkat VIII/IX. Kelas 7 tetap susunan lama.
        if (gradeWeight === 8 || gradeWeight === 9) {
          return /VIII|IX/.test(String(m.tingkat || '').toUpperCase())
        }
        return !/VIII|IX/.test(String(m.tingkat || '').toUpperCase())
      } else {
        const matchUnit = mJenjang === 'SMK' || mJenjang === 'SEMUA' || mJenjang === 'SMP & SMK'
        if (!matchUnit) return false
        if (!isMapelMatchGrade(m.tingkat, gradeWeight)) return false
        if (!isMapelMatchSemester(m.semester, selectedSemester)) return false
        return true
      }
    })
    .map((m: any) => ({
      id: m.id,
      nama: namaResmiMapelRapor(String(m.nama_mapel)),
      namaAsli: String(m.nama_mapel).trim(),
      kelompok: isSmk ? 'A. Mata Pelajaran' : normalizeKelompokMapel(m.kelompok, unitSiswa),
      urutan: m.urutan ?? 999,
    }))
    .sort((a, b) => {
      if (isSmk) {
        const ra = urutanRaporSmk(a.nama)
        const rb = urutanRaporSmk(b.nama)
        if (ra !== rb) return ra - rb
      }
      if (a.kelompok !== b.kelompok) return a.kelompok.localeCompare(b.kelompok)
      if (a.urutan !== b.urutan) return a.urutan - b.urutan
      return a.nama.localeCompare(b.nama)
    })

  // Ekstrakurikuler Pramuka & Qiro'ah — disaring per jenjang seperti mapel
  // akademik. Tanpa saringan ini, baris SMK ikut masuk ke rapor SMP (dan
  // sebaliknya): mis. QIRO'AH SMK (id 55) tampil berdampingan dengan
  // QIRO,AH SMP (id 17) karena dedupe di bawah hanya membuang nama yang
  // persis sama. Sengaja hanya jenjang (tanpa cek tingkat/semester seperti
  // cabang akademik SMK) karena baris ekskul bertingkat "Semua Tingkat".
  const mapelEkskul = allRows
    .filter((m: any) => {
      if (!/qiro|pramuka|ekstra/i.test(String(m.nama_mapel || ''))) return false
      const mJenjang = String(m.jenjang || 'SMP').trim().toUpperCase()
      if (!isSmk) {
        return mJenjang === 'SMP' || mJenjang === 'SEMUA' || mJenjang === 'SMP & SMK'
      }
      return mJenjang === 'SMK' || mJenjang === 'SEMUA' || mJenjang === 'SMP & SMK'
    })
    .reduce((acc: { id: number; nama: string }[], curr: any) => {
      const cleanName = String(curr.nama_mapel || '').trim()
      if (!acc.some((item) => item.nama.toLowerCase() === cleanName.toLowerCase())) {
        acc.push({ id: curr.id, nama: cleanName })
      }
      return acc
    }, [])
    .sort((a, b) => urutanRaporSmk(a.nama) - urutanRaporSmk(b.nama))

  // 2. Ambil nilai siswa pada semester & tahun ajaran terpilih
  const { data: nilaiSiswa } = await supabase
    .from('nilai')
    .select('*')
    .eq('siswa_id', targetSiswa.id)
    .eq('semester', selectedSemester)
    .eq('tahun_ajaran', selectedTahunAjaran)

  // 3. Ambil ringkasan materi jurnal kelas
  let materiPerMapelMap = new Map<string, string>()
  if (targetSiswa.kelas_id) {
    const { data: jurnalKelas } = await supabase
      .from('jurnal_agenda')
      .select('mapel, materi')
      .eq('kelas_id', targetSiswa.kelas_id)
      .eq('semester', selectedSemester)
      .eq('tahun_ajaran', selectedTahunAjaran)
      .order('created_at', { ascending: false })
      .limit(60)

    ;(jurnalKelas || []).forEach((j: any) => {
      const mKey = String(j.mapel || '').trim().toLowerCase()
      const matText = String(j.materi || '').trim()
      if (mKey && matText) {
        const existing = materiPerMapelMap.get(mKey) || ''
        if (!existing.includes(matText) && existing.length < 180) {
          materiPerMapelMap.set(mKey, existing ? `${existing}; ${matText}` : matText)
        }
      }
    })
  }

  // 4. Ambil rekap ketidakhadiran siswa
  const { data: absensiSiswa } = await supabase
    .from('absensi')
    .select('tanggal, status, jam_ke')
    .eq('siswa_id', targetSiswa.id)
    .eq('semester', selectedSemester)
    .eq('tahun_ajaran', selectedTahunAjaran)

  const presensiHarianMap = new Map<string, string>()
  ;(absensiSiswa || []).forEach((a) => {
    const tgl = a.tanggal
    const jamStr = a.jam_ke || ''
    const isJam1 = jamStr.includes('Jam Ke-1') || jamStr.includes('Ke-1')
    if (!presensiHarianMap.has(tgl) || isJam1) {
      presensiHarianMap.set(tgl, a.status)
    }
  })

  const statusList = Array.from(presensiHarianMap.values())
  const { data: siswaSegar } = await supabase.from('siswa').select('rapor_sakit, rapor_izin, rapor_alfa').eq('id', targetSiswa.id).maybeSingle()
  const sakit = (siswaSegar?.rapor_sakit ?? targetSiswa.rapor_sakit) ?? statusList.filter((st) => st === 'SAKIT').length
  const izin = (siswaSegar?.rapor_izin ?? targetSiswa.rapor_izin) ?? statusList.filter((st) => st === 'IZIN').length
  const alpa = (siswaSegar?.rapor_alfa ?? targetSiswa.rapor_alfa) ?? statusList.filter((st) => st === 'ALPA').length

  const findNilaiRow = (mapelId: number, mapelNama: string) => {
    const rows = nilaiSiswa || []
    return (
      rows.find((n: any) => Number(n.mapel_id) === Number(mapelId)) ||
      rows.find(
        (n: any) =>
          String(n.mata_pelajaran || '').trim().toLowerCase() === mapelNama.trim().toLowerCase()
      ) ||
      null
    )
  }

  // Nilai akhir rapor: utamakan kolom nilai_akhir (nilai final yang disimpan
  // guru dari live editor rapor), bila kosong pakai rata-rata komponen
  // tugas/UTS/UAS yang benar-benar ada (> 0) seperti sebelumnya. Dipakai
  // mapel akademik, Qiro'ah, dan ekstrakurikuler supaya konsisten.
  const resolveNilaiAkhir = (rowN: any): { hasNilai: boolean; avgNum: number | null } => {
    const akhir = rowN?.nilai_akhir
    if (typeof akhir === 'number' && Number.isFinite(akhir)) {
      return { hasNilai: true, avgNum: Math.round(akhir) }
    }
    const komps = [rowN?.nilai_tugas, rowN?.nilai_uts, rowN?.nilai_uas].filter(
      (v): v is number => typeof v === 'number' && v > 0
    )
    if (komps.length === 0) return { hasNilai: false, avgNum: null }
    return { hasNilai: true, avgNum: Math.round(komps.reduce((a, b) => a + b, 0) / komps.length) }
  }

  const rowQiroah = (nilaiSiswa || []).find((n: any) => /qiro/i.test(n.mata_pelajaran || ''))
  // Tanpa nilai Qiroah sama sekali, jangan tampilkan nilai palsu.
  const { hasNilai: hasNilaiQiroah, avgNum: nilaiQiroahNum } = resolveNilaiAkhir(rowQiroah)
  const predikatQiroah =
    hasNilaiQiroah && nilaiQiroahNum !== null
      ? getPredikatRapor(nilaiQiroahNum, "Qiro'ah & Tahfidz")
      : null
  const rowShalat = (nilaiSiswa || []).find((n: any) => /shalat berjamaah/i.test(n.mata_pelajaran || ''))
  const { hasNilai: hasNilaiShalat, avgNum: nilaiShalatNum } = resolveNilaiAkhir(rowShalat)
  const predikatShalat =
    hasNilaiShalat && nilaiShalatNum !== null
      ? getPredikatRapor(nilaiShalatNum, 'Shalat Berjamaah & Adab Islami')
      : getPredikatRapor(90, 'Shalat Berjamaah & Adab Islami')

  const mapelContexts: RaporMapelContextItem[] = []
  const groupedSections = new Map<string, typeof filteredAcademicMapel>()

  filteredAcademicMapel.forEach((m) => {
    const list = groupedSections.get(m.kelompok) || []
    list.push(m)
    groupedSections.set(m.kelompok, list)
  })

  const sembunyikanKkmPredikat = !isSmk && (gradeWeight === 8 || gradeWeight === 9)
  let academicTableRowsHtml = ''
  if (groupedSections.size === 0) {
    academicTableRowsHtml = `<tr><td colspan="${sembunyikanKkmPredikat ? 4 : 6}" style="text-align: center;">Belum ada mata pelajaran ${unitSiswa} terdaftar di database.</td></tr>`
  } else {
    Array.from(groupedSections.entries()).forEach(([kelompokTitle, items]) => {
      academicTableRowsHtml += `
        <tr>
          <td colspan="${sembunyikanKkmPredikat ? 4 : 6}" style="background-color: #e2e8f0; font-weight: bold; font-size: 9.2pt; padding: 5px 6px;">
            ${kelompokTitle}
          </td>
        </tr>
      `

      items.forEach((mapel, idx) => {
        const rowN = findNilaiRow(mapel.id, mapel.namaAsli) || {}
        const { hasNilai, avgNum } = resolveNilaiAkhir(rowN)
        const predObj =
          hasNilai && avgNum !== null ? getPredikatRapor(avgNum, mapel.nama) : null

        const materiJurnal = materiPerMapelMap.get(mapel.namaAsli.toLowerCase()) || ''
        mapelContexts.push({
          id: mapel.id,
          nama: mapel.nama,
          nilaiAkhir: hasNilai ? avgNum : null,
          materiJurnal,
        })

        const aiTextRaw =
          aiDescriptions[String(mapel.id)] || aiDescriptions[mapel.namaAsli] || aiDescriptions[mapel.nama] || ''
        const finalDeskripsi = aiTextRaw
          ? clampCapaianText(aiTextRaw, unitSiswa)
          : getDeskripsiTetapRapor(mapel.nama, hasNilai ? avgNum : null)

        const cellPadding = '5px 6px'

        academicTableRowsHtml += `
          <tr>
            <td style="text-align: center; padding: ${cellPadding};">${idx + 1}</td>
            <td style="padding: ${cellPadding};"><b>${mapel.nama}</b></td>
            ${sembunyikanKkmPredikat ? '' : `<td style="text-align: center; padding: ${cellPadding};">75</td>`}
            <td style="text-align: center; font-weight: bold; font-size: 10pt; padding: ${cellPadding};">
              ${hasNilai ? avgNum : '-'}
            </td>
            ${sembunyikanKkmPredikat ? '' : `<td style="text-align: center; font-weight: bold; white-space: nowrap; font-size: 8.8pt; padding: ${cellPadding};">${predObj ? `${predObj.huruf} (${predObj.keterangan})` : '-'}</td>`}
            <td data-mapel-desc-id="${mapel.id}" data-mapel-desc-name="${mapel.nama}" style="font-size: 8.6pt; text-align: justify; padding: ${cellPadding};">
              ${finalDeskripsi}
            </td>
          </tr>
        `
      })
    })
  }

  // Keputusan Kenaikan / Kelulusan
  let teksKeputusan = ''
  if (selectedSemester === 'Genap') {
    if (!isSmk) {
      if (gradeWeight === 7) teksKeputusan = 'NAIK KE KELAS VIII (DELAPAN)'
      else if (gradeWeight === 8) teksKeputusan = 'NAIK KE KELAS IX (SEMBILAN)'
      else teksKeputusan = `LULUS DARI SATUAN PENDIDIKAN ${namaSatuanPendidikan}`
    } else {
      if (gradeWeight === 10) teksKeputusan = 'NAIK KE KELAS XI (SEBELAS)'
      else if (gradeWeight === 11) teksKeputusan = 'NAIK KE KELAS XII (DUA BELAS)'
      else teksKeputusan = `LULUS DARI SATUAN PENDIDIKAN ${namaSatuanPendidikan}`
    }
  }

  const ttlText =
    targetSiswa.tempat_lahir || targetSiswa.tanggal_lahir
      ? `${targetSiswa.tempat_lahir || '................'}, ${targetSiswa.tanggal_lahir || '................'}`
      : '........................................................'

  // Logo & Watermark dinamis SMP vs SMK (khusus Halaman 2, 3, & 4; fallback ke logo-smp.jpg)
  const logoUnitUrl = isSmk ? `${originUrl}/logo-smk.png` : (gradeWeight === 8 || gradeWeight === 9) ? `${originUrl}/logo-mts.png` : `${originUrl}/logo-smp.jpg`
  const pageWatermarkHtml = (!isSmk && (gradeWeight === 8 || gradeWeight === 9)) ? '' : `
    <div class="page-watermark" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); opacity: 0.22; z-index: 0; pointer-events: none; print-color-adjust: exact; -webkit-print-color-adjust: exact;">
      <img src="${logoUnitUrl}" onerror="this.onerror=null;this.src='${originUrl}/logo-smp.jpg'" alt="Watermark Unit" style="width: 360px; height: 360px; object-fit: contain; print-color-adjust: exact; -webkit-print-color-adjust: exact;" />
    </div>
  `
  // Halaman akademik SMK: watermark digeser sedikit ke bawah dan diperkecil
  // sangat sedikit agar ujung atas logo tidak tertutup latar opak baris
  // kelompok/header tabel saat dicetak. Opasitas tetap sama.
  const pageWatermarkAkademikHtml = isSmk ? `
    <div class="page-watermark page-watermark-akademik-smk" style="position: absolute; top: 54%; left: 50%; transform: translate(-50%, -50%); opacity: 0.22; z-index: 0; pointer-events: none; print-color-adjust: exact; -webkit-print-color-adjust: exact;">
      <img src="${logoUnitUrl}" onerror="this.onerror=null;this.src='${originUrl}/logo-smp.jpg'" alt="Watermark Unit" style="width: 350px; height: 350px; object-fit: contain; print-color-adjust: exact; -webkit-print-color-adjust: exact;" />
    </div>
  ` : pageWatermarkHtml

  // Kop Surat Halaman 3 (SMK fallback ke header teks resmi jika kop-smk.png belum tersedia)
  const kopRaporHtml = !isSmk && (gradeWeight === 8 || gradeWeight === 9)
    ? `
      <div style="border-bottom: 3px double #000; padding-bottom: 6px; margin-bottom: 4px; display: flex; align-items: center; justify-content: center; gap: 14px;">
        <div style="flex: 0 0 auto;">
          <img src="${originUrl}/logo-kemenag-mts.png" alt="Logo Kemenag" style="width: 96px; height: 96px; object-fit: contain; display: block;" onerror="this.style.display='none';" />
        </div>
        <div style="text-align: center; flex: 1;">
          <p style="margin: 0; font-size: 11pt; font-weight: bold; letter-spacing: 0.5px;">KEMENTERIAN AGAMA REPUBLIK INDONESIA</p>
          <h2 style="margin: 3px 0; font-size: 16pt; font-weight: bold; letter-spacing: 0.8px;">MTs MUNA MUSTOFA</h2>
          <p style="margin: 0; font-size: 10pt; font-style: italic;">Jl. PPTQ Muna Mustofa Kecamatan Gisting Kabupaten Tanggamus - Lampung</p>
        </div>
        <div style="flex: 0 0 auto;">
          <img src="${originUrl}/logo-mts.png" alt="Logo MTs Muna Mustofa" style="width: 96px; height: 96px; object-fit: contain; display: block;" onerror="this.style.display='none';" />
        </div>
      </div>
    `
    : !isSmk
    ? `<img src="${originUrl}/kop-surat.png" alt="Kop Surat SMP" style="width: 100%; height: auto; display: block;" />`
    : `
      <div style="border-bottom: 3px double #000; padding-bottom: 6px; margin-bottom: 4px; display: flex; align-items: center; justify-content: center; gap: 14px;">
        <div style="flex: 0 0 auto;">
          <img src="${originUrl}/logo-smk.png" alt="Logo SMK" style="width: 104px; height: 104px; object-fit: contain; display: block;" onerror="this.style.display='none';" />
        </div>
        <div style="text-align: center; flex: 1;">
          <p style="margin: 0; font-size: 11pt; font-weight: bold; letter-spacing: 0.5px;">YAYASAN PONDOK PESANTREN MUNA MUSTOFA LAMPUNG</p>
          <h2 style="margin: 3px 0; font-size: 16pt; font-weight: bold; letter-spacing: 0.8px;">SMK MUNA MUSTOFA</h2>
          <p style="margin: 0; font-size: 10pt; font-weight: bold;">Kompetensi Keahlian: Desain Komunikasi Visual (DKV)</p>
          <p style="margin: 3px 0 0 0; font-size: 9.5pt;">Alamat: Jl. PPTQ Muna Mustofa Kecamatan Gisting Kabupaten Tanggamus 35376</p>
        </div>
        <div style="flex: 0 0 auto;">
          <div style="width: 73px; height: 104px; overflow: hidden;"><img src="${originUrl}/logo-provinsi-lampung-smk.png" alt="Logo Provinsi Lampung" style="width: 138px; height: 138px; max-width: none; display: block; transform: translate(-32px, -18px);" onerror="this.style.display='none';" /></div>
        </div>
      </div>
    `

  // Blok TTD Kepala Sekolah
  const renderTtdKepsekVisual = (leftStempel: string, leftTtd: string, heightBox: string) => {
    const showStempel = pakaiCapKepsek
    const showTtd = pakaiTtdKepsek
    const stempelSrc = isSmk
      ? `${originUrl}/stempel-sekolah-smk.png`
      : `${originUrl}/stempel-sekolah.png`
    if (!showStempel && !showTtd) {
      return `<div style="height: ${heightBox};"></div>`
    }
    return `
      <div style="position: relative; height: ${heightBox}; display: flex; align-items: center; justify-content: center;">
        ${showStempel ? `<img src="${stempelSrc}" alt="Stempel" style="position: absolute; left: ${leftStempel}; top: 0px; height: 72px; opacity: 0.9; z-index: 1;" />` : ''}
        ${showTtd ? `<img src="${originUrl}${isSmk ? '/ttd-yayasan.png' : '/ttd-kepsek.png'}" alt="TTD Kepsek" style="position: absolute; left: ${leftTtd}; top: 4px; height: 58px; z-index: 2;" />` : ''}
      </div>
    `
  }

  const htmlRaporLengkap = `
    <!-- ==================== HALAMAN 1: COVER RAPOR (BERSIH TANPA WATERMARK) ==================== -->
    <div class="page-section cover-box">
      <div style="text-align: center; margin-top: 24px;">
        <img src="${logoUnitUrl}" onerror="this.onerror=null;this.src='${originUrl}/logo-smp.jpg'" alt="Logo Sekolah" style="width: 115px; height: 115px; object-fit: contain; margin: 0 auto;" />
        <h2 style="margin: 18px 0 4px 0; font-size: 16pt; letter-spacing: 1px; text-transform: uppercase;">
          LAPORAN HASIL BELAJAR
        </h2>
        <h3 style="margin: 0 0 6px 0; font-size: 14pt; letter-spacing: 0.8px; text-transform: uppercase;">
          (RAPOR PESERTA DIDIK)
        </h3>
        <p style="margin: 0; font-size: 12pt; font-weight: bold; text-transform: uppercase;">
          ${namaSatuanPendidikan}
        </p>
        ${
          isSmk
            ? `<p style="margin: 4px 0 0 0; font-size: 10.5pt; font-weight: bold;">Program Keahlian: Desain Komunikasi Visual (DKV)</p>`
            : ''
        }
      </div>

      <div style="margin: 70px auto 60px auto; width: 82%; text-align: center;">
        <p style="margin: 0 0 8px 0; font-size: 11pt; font-weight: bold;">NAMA PESERTA DIDIK :</p>
        <div style="border: 2px solid #000; padding: 12px 16px; font-size: 14pt; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 24px;">
          ${targetSiswa.nama_lengkap.toUpperCase()}
        </div>

        <p style="margin: 0 0 8px 0; font-size: 11pt; font-weight: bold;">NIS / NISN :</p>
        <div style="border: 2px solid #000; padding: 10px 16px; font-size: 12.5pt; font-weight: bold; letter-spacing: 1px;">
          ${targetSiswa.nis || '-'} / ${targetSiswa.nisn || '-'}
        </div>
      </div>

      <div style="text-align: center; margin-top: 80px; font-size: 11pt; font-weight: bold; line-height: 1.5; text-transform: uppercase;">
        <p style="margin: 0;">YAYASAN PONDOK PESANTREN MUNA MUSTOFA LAMPUNG</p>
        <p style="margin: 0;">${namaSatuanPendidikan}</p>
        <p style="margin: 4px 0 0 0; font-size: 9.5pt; font-weight: normal; text-transform: none;">
          ${alamatResmi}
        </p>
        <p style="margin: 14px 0 0 0; font-size: 10.5pt;">
          KEMENTERIAN PENDIDIKAN DASAR DAN MENENGAH<br/>REPUBLIK INDONESIA
        </p>
      </div>
    </div>

    <div class="page-break"></div>

    <!-- ==================== HALAMAN 2: IDENTITAS SEKOLAH & PESERTA DIDIK ==================== -->
    <div class="page-section" style="position: relative;">
      ${pageWatermarkHtml}
      <div style="position: relative; z-index: 1;">
        <div style="text-align: center; margin-bottom: 14px;">
          <h3 style="margin: 0; font-size: 12.5pt; text-transform: uppercase; text-decoration: underline;">
            IDENTITAS SATUAN PENDIDIKAN &amp; PESERTA DIDIK
          </h3>
        </div>

        <h4 class="section-title">I. IDENTITAS SATUAN PENDIDIKAN</h4>
        <table class="table-identitas" style="margin-bottom: 14px;">
          <tr><td style="width: 34%;">1. Nama Satuan Pendidikan</td><td style="width: 3%;">:</td><td><b>${namaSatuanPendidikan}</b></td></tr>
          <tr><td>2. NPSN</td><td>:</td><td><b>${npsnSekolah}</b></td></tr>
          <tr><td>3. Alamat Sekolah</td><td>:</td><td>${alamatResmi}</td></tr>
          <tr><td>4. Kabupaten / Provinsi</td><td>:</td><td>Kabupaten Tanggamus / Provinsi Lampung</td></tr>
          ${
            isSmk
              ? `<tr><td>5. Program / Konsentrasi Keahlian</td><td>:</td><td>Desain Komunikasi Visual (DKV)</td></tr>`
              : ''
          }
        </table>

        <h4 class="section-title">II. KETERANGAN TENTANG DIRI PESERTA DIDIK</h4>
        <table class="table-identitas">
          <tr><td style="width: 34%;">1. Nama Peserta Didik (Lengkap)</td><td style="width: 3%;">:</td><td><b>${targetSiswa.nama_lengkap.toUpperCase()}</b></td></tr>
          <tr><td>2. Nomor Induk / NISN</td><td>:</td><td>${targetSiswa.nis || '-'} / ${targetSiswa.nisn || '-'}</td></tr>
          <tr><td>3. Tempat, Tanggal Lahir</td><td>:</td><td>${ttlText}</td></tr>
          <tr><td>4. Jenis Kelamin</td><td>:</td><td>${targetSiswa.jenis_kelamin || 'Laki-laki / Perempuan'}</td></tr>
          <tr><td>5. Agama</td><td>:</td><td>${targetSiswa.agama || 'Islam'}</td></tr>
          <tr><td>6. Status dalam Keluarga</td><td>:</td><td>${targetSiswa.status_keluarga || 'Anak Kandung'}</td></tr>
          <tr><td>7. Anak ke</td><td>:</td><td>${targetSiswa.anak_ke || '........'}</td></tr>
          <tr><td>8. Alamat Peserta Didik</td><td>:</td><td>${targetSiswa.alamat || '........................................................'}</td></tr>
          <tr><td>9. Nomor Telepon Rumah / HP</td><td>:</td><td>${targetSiswa.telepon || '........................................................'}</td></tr>
          <tr><td>10. Sekolah Asal</td><td>:</td><td>${sekolahAsalDefault}</td></tr>
          <tr><td>11. Diterima di Sekolah Ini</td><td></td><td></td></tr>
          <tr><td style="padding-left: 16px;">a. Di Kelas</td><td>:</td><td><b>${targetSiswa.diterima_kelas || namaKelasStr}</b></td></tr>
          <tr><td style="padding-left: 16px;">b. Pada Tanggal</td><td>:</td><td>${targetSiswa.diterima_tanggal || `Juli ${selectedTahunAjaran.split('/')[0]}`}</td></tr>
          <tr><td>12. Nama Orang Tua</td><td></td><td></td></tr>
          <tr><td style="padding-left: 16px;">a. Ayah</td><td>:</td><td>${targetSiswa.nama_ayah || '........................................................'}</td></tr>
          <tr><td style="padding-left: 16px;">b. Ibu</td><td>:</td><td>${targetSiswa.nama_ibu || '........................................................'}</td></tr>
          <tr><td>13. Alamat Orang Tua</td><td>:</td><td>${targetSiswa.alamat_orang_tua || targetSiswa.alamat || '........................................................'}</td></tr>
          <tr><td>14. Pekerjaan Orang Tua (Ayah / Ibu)</td><td>:</td><td>${targetSiswa.pekerjaan_ayah || '....................................'} / ${targetSiswa.pekerjaan_ibu || '....................................'}</td></tr>
          <tr><td>15. Nama Wali Peserta Didik</td><td>:</td><td>${targetSiswa.nama_wali || '-'}</td></tr>
          <tr><td>16. Pekerjaan Wali Peserta Didik</td><td>:</td><td>${targetSiswa.pekerjaan_wali || '-'}</td></tr>
        </table>

        <!-- KOTAK PAS FOTO 3X4 & TTD KEPALA SEKOLAH -->
        <table style="width: 100%; border: none; margin-top: 24px; font-size: 9.5pt;">
          <tr>
            <td style="width: 45%; border: none; text-align: center; vertical-align: middle;">
              <div style="width: 85px; height: 112px; border: 1px solid #000; margin: 0 auto; display: flex; align-items: center; justify-content: center; font-size: 8.5pt; color: #555;">
                Pas Foto<br/>3 x 4 cm
              </div>
            </td>
            <td style="width: 55%; border: none; text-align: left; vertical-align: top; padding-left: 20px;">
              ${kotaTtd}, Juli ${selectedTahunAjaran.split('/')[0]}<br/>
              <strong>Kepala ${namaSatuanTitle},</strong>
              ${renderTtdKepsekVisual('-10px', '10px', '68px')}
              <u><strong>${finalNamaKepsek}</strong></u><br/>
              ${finalNipKepsek}
            </td>
          </tr>
        </table>
      </div>
    </div>

    <div class="page-break"></div>

    <!-- ==================== HALAMAN 3: CAPAIAN KOMPETENSI AKADEMIK (NILAI & DESKRIPSI) ==================== -->
    <div class="page-section" style="position: relative;">
      ${pageWatermarkAkademikHtml}
      <div style="position: relative; z-index: 1;">
        <div style="text-align: center; margin-bottom: 10px;">
          ${kopRaporHtml}
        </div>

        <div style="text-align: center; margin-bottom: 12px;">
          <h2 style="margin: 0; font-size: 12pt; letter-spacing: 0.6px; text-transform: uppercase;">
            LAPORAN HASIL BELAJAR PESERTA DIDIK (${unitSiswa})
          </h2>
        </div>

        <table class="table-identitas" style="margin-bottom: 12px; font-size: 9.5pt;">
          <tr>
            <td style="width: 20%; white-space: nowrap;">Nama Peserta Didik</td>
            <td style="width: 34%;">: <b>${targetSiswa.nama_lengkap.toUpperCase()}</b></td>
            <td style="width: 18%;">Kelas / Fase</td>
            <td style="width: 28%;">: <b>${namaKelasStr} / Fase ${faseKurikulum}</b></td>
          </tr>
          <tr>
            <td>NIS / NISN</td>
            <td>: ${targetSiswa.nis || '-'} / ${targetSiswa.nisn || '-'}</td>
            <td>Semester</td>
            <td>: ${selectedSemester}</td>
          </tr>
          <tr>
            <td>Nama Sekolah</td>
            <td>: ${namaSatuanTitle}</td>
            <td>Tahun Pelajaran</td>
            <td>: ${selectedTahunAjaran}</td>
          </tr>
        </table>

        <h4 class="section-title">A. CAPAIAN KOMPETENSI AKADEMIK</h4>
        <table class="table-data" style="margin-bottom: 10px;">
          <thead>
            <tr>
              <th style="width: 5%; text-align: center;">No</th>
              <th style="width: 26%; text-align: left;">Mata Pelajaran</th>
              ${sembunyikanKkmPredikat ? '' : '<th style="width: 7%; text-align: center;">KKM</th>'}
              <th style="width: 10%; text-align: center;">Nilai Akhir</th>
              ${sembunyikanKkmPredikat ? '' : '<th style="width: 13%; text-align: center;">Predikat</th>'}
              <th style="width: ${sembunyikanKkmPredikat ? 59 : 39}%; text-align: left;">Capaian Kompetensi</th>
            </tr>
          </thead>
          <tbody>
            ${academicTableRowsHtml}
          </tbody>
        </table>
      </div>
    </div>

    <div class="page-break"></div>

    <!-- ==================== HALAMAN 4: PEMBIASAAN, EKSKUL, ABSENSI & PENGESAHAN ==================== -->
    <div class="page-section" style="position: relative;">
      ${pageWatermarkHtml}
      <div style="position: relative; z-index: 1;">
        ${(!isSmk && (gradeWeight === 8 || gradeWeight === 9)) ? `
        <h4 class="section-title">KOKURIKULER</h4>
        <table class="table-data" style="margin-bottom: 14px;">
          <tbody><tr><td style="font-size: 9.5pt; line-height: 1.5;">Siswa baik dalam menunjukkan kepedulian terhadap lingkungan melalui pembiasaan hidup bersih, disiplin, dan gotong royong, serta mengembangkan sikap empati, solidaritas, dan kepedulian sosial melalui kegiatan berbagi kepada sesama, serta cinta terhadap ilmu pengetahuan untuk menyongsong masa depan yang cerah dan gemilang.</td></tr></tbody>
        </table>
        ` : `
        <!-- Header Mini Identitas Siswa agar lembar ke-4 tetap jelas kepemilikannya -->
        <table class="table-identitas" style="margin-bottom: 14px; font-size: 9.5pt; border-bottom: 1.5px solid #000; padding-bottom: 6px;">
          <tr>
            <td style="width: 20%; white-space: nowrap;">Nama Peserta Didik</td>
            <td style="width: 34%;">: <b>${targetSiswa.nama_lengkap.toUpperCase()}</b></td>
            <td style="width: 18%;">Kelas / Fase</td>
            <td style="width: 28%;">: <b>${namaKelasStr} / Fase ${faseKurikulum}</b></td>
          </tr>
          <tr>
            <td>NIS / NISN</td>
            <td>: ${targetSiswa.nis || '-'} / ${targetSiswa.nisn || '-'}</td>
            <td>Semester / TA</td>
            <td>: ${selectedSemester} / ${selectedTahunAjaran}</td>
          </tr>
        </table>

        `}

        <h4 class="section-title">B. PEMBIASAAN KEAGAMAAN &amp; QIRO&apos;AH</h4>
        <table class="table-data" style="margin-bottom: 14px;">
          <thead>
            <tr>
              <th style="width: 5%; text-align: center;">No</th>
              <th style="width: 28%; text-align: left;">Aspek Pembiasaan</th>
              <th style="width: 15%; text-align: center;">Predikat</th>
              <th style="width: 52%; text-align: left;">Keterangan Capaian</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align: center;">1</td>
              <td><b>Qiro&apos;ah &amp; Tahsin Al-Qur&apos;an</b></td>
              <td data-ekskul-predikat="QIRO'AH PEMBIASAAN" style="text-align: center; font-weight: bold; white-space: nowrap;">${predikatQiroah ? `${predikatQiroah.huruf} (${predikatQiroah.keterangan})` : '-'}</td>
              <td data-ekskul-desc="QIRO'AH PEMBIASAAN" style="font-size: 8.8pt;">${predikatQiroah ? getDeskripsiEkskulByPredikat("QIRO'AH", predikatQiroah.huruf) : 'Belum ada penilaian Qiro&apos;ah &amp; Tahsin Al-Qur&apos;an pada semester ini.'}</td>
            </tr>
            <tr>
              <td style="text-align: center;">2</td>
              <td><b>Shalat Berjamaah &amp; Adab Islami</b></td>
              <td data-ekskul-predikat="SHALAT BERJAMAAH &amp; ADAB ISLAMI" style="text-align: center; font-weight: bold; white-space: nowrap;">${predikatShalat.huruf} (${predikatShalat.keterangan})</td>
              <td data-ekskul-desc="SHALAT BERJAMAAH &amp; ADAB ISLAMI" style="font-size: 8.8pt;">${getDeskripsiEkskulByPredikat('SHALAT BERJAMAAH & ADAB ISLAMI', predikatShalat.huruf)}</td>
            </tr>
          </tbody>
        </table>

        ${
          isSmk
            ? `
              <h4 class="section-title">C. PRAKTIK KERJA LAPANGAN (PKL)</h4>
              <table class="table-data" style="margin-bottom: 14px;">
                <thead>
                  <tr>
                    <th style="width: 5%; text-align: center;">No</th>
                    <th style="width: 30%; text-align: left;">Mitra DU/DI</th>
                    <th style="width: 25%; text-align: left;">Lokasi</th>
                    <th style="width: 15%; text-align: center;">Lamanya</th>
                    <th style="width: 25%; text-align: left;">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="text-align: center;">1</td>
                    <td>-</td>
                    <td>-</td>
                    <td style="text-align: center;">-</td>
                    <td>Belum melaksanakan PKL pada semester ini.</td>
                  </tr>
                </tbody>
              </table>
            `
            : ''
        }

        <h4 class="section-title">${isSmk ? 'D' : 'C'}. KEGIATAN EKSTRAKURIKULER</h4>
        <table class="table-data" style="margin-bottom: 14px;">
          <thead>
            <tr>
              <th style="width: 5%; text-align: center;">No</th>
              <th style="width: 28%; text-align: left;">Kegiatan Ekstrakurikuler</th>
              <th style="width: 15%; text-align: center;">Predikat</th>
              <th style="width: 52%; text-align: left;">Keterangan</th>
            </tr>
          </thead>
          <tbody>
            ${
              mapelEkskul.length > 0
                ? mapelEkskul
                    .map((m, idx) => {
                      const rowN = findNilaiRow(m.id, m.nama) || {}
                      // Sama seperti mapel akademik: utamakan nilai_akhir,
                      // bila kosong rata-rata komponen yang ada (> 0). Tanpa
                      // nilai sama sekali, jangan tampilkan predikat palsu.
                      const { hasNilai, avgNum: avg } = resolveNilaiAkhir(rowN)
                      const predObj =
                        hasNilai && avg !== null ? getPredikatRapor(avg, m.nama) : null
                      return `
                      <tr>
                        <td style="text-align: center;">${idx + 1}</td>
                        <td><b>${m.nama}</b></td>
                        <td data-ekskul-predikat="${m.nama}" style="text-align: center; font-weight: bold; white-space: nowrap;">${predObj ? `${predObj.huruf} (${predObj.keterangan})` : '-'}</td>
                        <td data-ekskul-desc="${m.nama}" style="font-size: 8.8pt;">${predObj ? getDeskripsiTetapRapor(m.nama, avg) : 'Belum dinilai pada semester ini.'}</td>
                      </tr>
                    `
                    })
                    .join('')
                : `
                  <tr>
                    <td style="text-align: center;">1</td>
                    <td><b>-</b></td>
                    <td style="text-align: center; font-weight: bold;">-</td>
                    <td style="font-size: 8.8pt;">Belum ada kegiatan ekstrakurikuler yang dinilai pada semester ini.</td>
                  </tr>
                `
            }
          </tbody>
        </table>

        <!-- KETIDAKHADIRAN & CATATAN WALI KELAS -->
        <table style="width: 100%; border: none; border-collapse: collapse; margin-bottom: 16px;">
          <tr>
            <td style="width: 38%; vertical-align: top; padding-right: 12px; border: none;">
              <h4 class="section-title">${isSmk ? 'E' : 'D'}. KETIDAKHADIRAN</h4>
              <table class="table-data">
                <tr>
                  <td style="width: 65%;">1. Sakit</td>
                  <td data-absensi="rapor_sakit" style="width: 35%; text-align: center;"><b>${sakit}</b> hari</td>
                </tr>
                <tr>
                  <td>2. Izin</td>
                  <td data-absensi="rapor_izin" style="text-align: center;"><b>${izin}</b> hari</td>
                </tr>
                <tr>
                  <td>3. Tanpa Keterangan</td>
                  <td data-absensi="rapor_alfa" style="text-align: center;"><b>${alpa}</b> hari</td>
                </tr>
              </table>
            </td>
            <td style="width: 62%; vertical-align: top; border: none;">
              <h4 class="section-title">${isSmk ? 'F' : 'E'}. CATATAN WALI KELAS</h4>
              <div style="border: 1px solid #000; padding: 9px 11px; min-height: 76px; font-size: 9pt; font-style: italic; background-color: rgba(250, 250, 250, 0.75);">
                &ldquo;Pertahankan semangat belajar, kedisiplinan, dan akhlak mulia baik di lingkungan sekolah maupun di rumah. Terus tingkatkan prestasi pada semester berikutnya.&rdquo;
              </div>
            </td>
          </tr>
        </table>

        ${
          selectedSemester === 'Genap'
            ? `
              <div style="border: 1.5px solid #000; padding: 9px 14px; margin-bottom: 16px; background-color: rgba(248, 250, 252, 0.8);">
                <p style="margin: 0; font-size: 9.5pt;">
                  <b>KEPUTUSAN:</b> Berdasarkan pencapaian seluruh kompetensi pada Semester Ganjil dan Genap Tahun Pelajaran ${selectedTahunAjaran}, peserta didik dinyatakan:
                </p>
                <p style="margin: 5px 0 0 0; font-size: 10.5pt; font-weight: bold; text-align: center; letter-spacing: 0.5px;">
                  ${teksKeputusan}
                </p>
              </div>
            `
            : ''
        }

        <!-- TANDA TANGAN 3 PIHAK -->
        <div style="margin-top: 18px; page-break-inside: avoid;">
          <table style="width: 100%; border: none; font-size: 9.5pt;">
            <tr>
              <td style="width: 45%; border: none; text-align: center; vertical-align: top;">
                Mengetahui,<br/>
                <strong>Orang Tua / Wali Peserta Didik</strong><br/><br/><br/><br/>
                ( .................................................... )
                ${(gradeWeight === 8 || gradeWeight === 9) && targetSiswa.nisn ? `<br/><img src="/qr-rapor/${String(targetSiswa.nisn).padStart(10, '0')}.png" style="width:95px;height:95px;margin-top:8px;display:block;margin-left:0;" onerror="this.style.display='none'" />` : ''}
              </td>
              <td style="width: 10%; border: none;"></td>
              <td style="width: 45%; border: none; text-align: center; vertical-align: top;">
                ${kotaTtd}, ${currentDateStr}<br/>
                <strong>${waliKelasInfo.jabatanLabel}</strong><br/><br/><br/><br/>
                <u><strong>${waliKelasInfo.nama}</strong></u><br/>
                NUPTK: ${waliKelasInfo.nuptk}
              </td>
            </tr>
            <tr>
              <td colspan="3" style="border: none; text-align: center; padding-top: 16px; vertical-align: top;">
                Mengetahui,<br/>
                <strong>Kepala ${namaSatuanTitle}</strong><br/>
                ${renderTtdKepsekVisual('41%', '46%', '68px')}
                <span style="display: inline-block; text-align: left;"><u><strong>${finalNamaKepsek}</strong></u><br/>${finalNipKepsek}</span>
              </td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  `

  return {
    targetSiswa,
    namaKelasStr,
    unitSiswa,
    faseKurikulum,
    htmlRaporLengkap,
    mapelContexts,
    ekskulContexts: [
      ...mapelEkskul.map((m) => ({ id: m.id, nama: m.nama })),
      { id: null, nama: 'SHALAT BERJAMAAH & ADAB ISLAMI' },
    ],
  }
}

// =========================================================================
// CAPAIAN KOMPETENSI RAPOR — TEMPLATE TETAP (bukan generate AI)
// Hasil sama setiap kali dijalankan. Tes AI 3 putaran 14 Des 2026:
// 9/39 kalimat terpotong, Bahasa Inggris soal evaluasi, PPKN
// "peningkatan kewajiban". Guru tetap bisa mengedit manual sesudahnya.
// =========================================================================
export async function generateAiCapaianRapor(params: {
  namaSiswa: string
  unit: 'SMP' | 'SMK'
  faseKelas: string
  mapelContexts: RaporMapelContextItem[]
}): Promise<Record<string, string>> {
  const { mapelContexts } = params
  const descriptions: Record<string, string> = {}
  mapelContexts.forEach((m) => {
    descriptions[String(m.id)] = getDeskripsiTetapRapor(m.nama, m.nilaiAkhir)
  })
  return descriptions
}
