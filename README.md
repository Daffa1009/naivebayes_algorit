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
1. Unggah `.xlsx`/`.csv` (baris 1 header, 1 baris = 1 data, 1 kolom label) atau pakai contoh slide (churn, spam).
2. Sidebar > Pengaturan: pilih kolom target, centang fitur (matikan kolom kode/nama), atur Laplace α dan pembagian data.
3. Kolom angka dengan banyak nilai otomatis dikelompokkan ke 3 rentang (bisa diubah, 0 = tanpa binning).
4. Lima tab: Prediksi, Prior & Likelihood, Evaluasi Model, Dataset, dan Insight & Saran AI. Tombol "Unduh hasil" mengekspor ke Excel.
5. Bila dataset punya kolom kode/nama responden (mis. `Kode_Responden`, `Nama_Inisial`), tab Prediksi menampilkan **Pilih Responden** (dengan pencarian). Memilih responden mengisi fitur otomatis, langsung menghitung klasifikasi, serta menampilkan kelas aktual, lencana Benar/Salah, dan status Data Latih/Data Uji sesuai split aktif.
6. Agar sama dengan Excel manual: isi satu kolom dengan `Latih`/`Uji` lalu pilih "Pakai kolom Latih/Uji".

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
