# Aplikasi Klasifikasi Naïve Bayes (Categorical)

Studi kasus: Klasifikasi Tingkat Kepuasan Pelanggan Kopi Ajoe Batusangkar. Fleksibel untuk dataset berlabel lain (churn, spam, dll). Perhitungan model berjalan di browser tanpa database; satu-satunya panggilan server adalah Route Handler untuk fitur Insight & Saran AI.

## Menjalankan
```bash
npm install
npm run dev   # http://localhost:3000
```

## Konfigurasi Environment Variable (Insight & Saran AI)
Buat file `.env.local` di root proyek:

```env
# Wajib untuk fitur Insight & Saran AI (provider utama: Google Gemini, model gemini-2.5-flash)
GEMINI_API_KEY=isi_api_key_gemini_anda

# Opsional, cadangan bila Gemini gagal / terkena rate limit (Groq, model llama-3.3-70b-versatile)
GROQ_API_KEY=isi_api_key_groq_anda
```

- `GEMINI_API_KEY` diambil di server melalui `process.env.GEMINI_API_KEY` dan dipakai ke Google Gemini API (`gemini-2.5-flash`). Bila model tersebut tidak tersedia untuk akun Anda, route otomatis mencoba model Gemini aktif lain (`gemini-3.5-flash-lite`, `gemini-flash-latest`).
- `GROQ_API_KEY` bersifat opsional dan hanya dipakai sebagai fallback ke endpoint OpenAI-compatible Groq (`llama-3.3-70b-versatile`) jika Gemini gagal. Bila model Groq tersebut tidak tersedia, route otomatis memilih model chat aktif dari daftar model akun Groq (mis. `openai/gpt-oss-120b`).
- Error upstream dicatat detail (status & response body) di log terminal server dan pesan spesifiknya dikembalikan ke UI untuk debugging.
- Jika kedua API key belum diatur, tab Insight & Saran AI tetap bisa dibuka dan akan menampilkan pesan ramah bahwa API key belum dikonfigurasi.
- Jalankan ulang server setelah mengubah `.env.local`.

## Cara pakai
1. Unggah `.xlsx`/`.csv` (baris 1 header, 1 baris = 1 data, 1 kolom label) atau pakai contoh kasus (churn, spam).
2. Setelah dataset terbaca, sidebar > Data & Kolom langsung terisi otomatis: kolom target (dari nama seperti `Kepuasan`/`Label`/`Churn`/`Spam`/`Y`, atau kolom kategorikal paling kanan / dengan nilai unik paling sedikit), fitur kategorikal selain target/kolom identitas/kolom penanda split, serta pembagian data (kolom `Set`/`Latih`/`Uji` bila ada, selain itu acak stratified 80:20). Semua tetap bisa diubah manual; catatan "Dipilih otomatis dari data Anda. Ubah jika perlu." dan tombol **Atur ulang otomatis** tersedia. Bila deteksi ragu, muncul peringatan singkat di sidebar.
3. Kolom angka dengan banyak nilai otomatis dikelompokkan ke 3 rentang (bisa diubah, 0 = tanpa binning).
4. Enam tab: **Dasbor** (ringkasan + 6 grafik), **Prediksi**, **Prior & Likelihood**, **Evaluasi Model**, **Dataset** (pencarian & urut), dan **Insight & Saran AI** (label "Tambahan"). Tombol "Unduh hasil" mengekspor ke Excel.
5. **Dasbor** menampilkan 6 kartu ringkasan, distribusi kelas, prior latih, Precision/Recall/F1 per kelas, confusion matrix heatmap, probabilitas posterior tiap data uji, dan **Faktor Pembeda** (rasio likelihood nilai fitur terbaik antara dua kelas pilihan Anda). Banner muncul bila ada kelas dengan data latih < 3.
6. Bila dataset punya kolom kode/nama responden (mis. `Kode_Responden`, `Nama_Inisial`), tab Prediksi menampilkan **Pilih Responden** (dengan pencarian). Memilih responden mengisi fitur otomatis, langsung menghitung klasifikasi, serta menampilkan kelas aktual, lencana Benar/Salah, dan status Data Latih/Data Uji sesuai split aktif.
7. Agar sama dengan Excel manual: isi satu kolom dengan `Latih`/`Uji` lalu pilih "Pakai kolom Latih/Uji".
8. **Validasi Leave-One-Out** ada di tab Evaluasi Model: tekan **Jalankan Leave-One-Out** untuk menguji setiap baris dengan model dari seluruh baris lain. Proses berjalan bertahap (UI tetap responsif) dengan bilah kemajuan, lalu menampilkan akurasi LOO, jumlah benar/salah, rincian per kelas, dan perbandingannya dengan akurasi pembagian Latih/Uji.

## Tampilan & tema
- Palet hangat minimalis dengan variabel CSS di `app/globals.css` (`--bg`, `--accent`, `--amber`, `--green`, `--red`, dll.).
- Sidebar parameter 300 px dapat diciutkan di desktop (transisi 200 ms) tanpa memengaruhi lebar area utama, bilah tab, maupun konten; di layar <768 px menjadi panel geser lewat tombol menu di topbar (tertutup secara bawaan).
- Mode gelap/terang lewat tombol di pojok kanan atas topbar (disimpan di `localStorage` key `nb-theme`).
- Responsif satu kolom di HP, konten maksimal 1200 px di desktop.

## Validasi Leave-One-Out (LOO)
- Untuk setiap baris i, model dilatih dari seluruh baris lain (count baris i dikurangi 1, prior dihitung ulang dari N−1) lalu baris i diprediksi memakai `predict()` yang sama.
- Nilai Laplace α mengikuti pengaturan aktif, sehingga hasil berubah sesuai α.
- Tidak mengubah perhitungan model utama, pembacaan kolom Latih/Uji, maupun hasil ekspor `.xlsx`.

## Tab "Insight & Saran AI"
- **Tanpa database / stateless**: dibuat manual lewat tombol **Generate Insight & Saran AI** (tidak otomatis saat slider/parameter digeser, hemat kuota). Ada indikator loading dan pesan error yang jelas.
- **Route Handler**: `app/api/insight/route.ts` (POST). Provider utama Gemini `gemini-2.5-flash`, fallback opsional Groq `llama-3.3-70b-versatile`. Bila kedua key kosong, mengembalikan pesan error ramah.
- **Data yang dikirim hanya ringkasan statistik** (bukan dataset mentah): judul kasus, kolom target, daftar kelas & prior, kategori dengan likelihood tertinggi per kelas untuk tiap fitur, evaluasi model (akurasi, macro F1, catatan kelas minoritas, Laplace α, jumlah data latih/uji), dan hasil prediksi aktif jika pengguna sudah menjalankan simulasi di tab Prediksi.
- **Output JSON terstruktur** dalam bahasa Indonesia dengan 3 bagian, ditampilkan sebagai 3 kartu:
  1. **Ringkasan Hasil** — terjemahan hasil statistik & prediksi ke bahasa sehari-hari.
  2. **Kenapa Hasilnya Seperti Ini** — analisis berdasarkan pola likelihood, prior, dan kualitas/evaluasi data.
  3. **Saran Bisnis / Tindak Lanjut** — rekomendasi tindakan praktis sesuai konteks judul kasus dan fitur.
- **State sesi & penanda perubahan**: hasil disimpan sementara di state; jika dataset, parameter, atau judul kasus berubah, muncul peringatan bahwa data telah berubah dan pengguna dapat menekan tombol untuk memperbarui.
- **Ekspor**: tombol **Salin Insight** menyalin teks ke clipboard, dan insight otomatis ikut disertakan pada ekspor `.xlsx` sebagai lembar "Insight AI".

## Rumus
- Prior = N(Cj) / N latih (tanpa smoothing)
- Likelihood = (n + α) / (N(Cj) + α·k), k = jumlah nilai unik fitur
- Skor = Prior × ∏ Likelihood; Probabilitas = skor ÷ jumlah skor semua kelas
- Split acak: stratified per kelas, jumlah uji = round(n × porsi), seed tetap
- Leave-One-Out: akurasi = jumlah prediksi benar ÷ jumlah seluruh baris (tiap baris diuji dengan model yang dilatih dari N−1 baris lainnya)
