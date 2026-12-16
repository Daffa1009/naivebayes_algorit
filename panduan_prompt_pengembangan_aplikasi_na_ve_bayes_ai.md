# Panduan Pengembangan Aplikasi Naïve Bayes + Insight & Saran AI

Dokumen ini berisi dua bagian utama:
1. **Prompt Instruksi untuk AI Agent** — siap salin (*copy-paste*) untuk memperbarui aplikasi Next.js Naïve Bayes Anda (judul kasus dinamis + tab **Insight & Saran AI** tanpa database).
2. **Panduan Langkah Manual** — cara mendapatkan API Key gratis (Google AI Studio / Gemini & Groq), memasangnya di proyek lokal, dan melakukan konfigurasi saat *deploy* ke Vercel.

---

## Bagian 1: Prompt Instruksi untuk AI Agent

Salin seluruh teks di dalam kotak kode di bawah ini dan kirimkan ke AI agent yang mengerjakan proyek Anda:

```text
Tolong perbarui aplikasi web Categorical Naïve Bayes (Next.js + TypeScript) ini dengan dua pembaruan utama tanpa menambahkan database:

### 1. Judul Kasus Dinamis & Dapat Diedit (Editable Case Title)
- Hapus teks hardcode pada bagian header halaman utama:
  - Hapus ikon cangkir kopi dan judul "Klasifikasi Tingkat Kepuasan Pelanggan Kopi Ajoe Batusangkar".
  - Hapus subjudul "Prototype v1 · Categorical Naïve Bayes · Kelompok 2 · Sistem Informasi UIN Mahmud Yunus Batusangkar".
- Ganti dengan komponen judul kasus dinamis yang bisa diedit langsung oleh pengguna:
  - Saat awal dibuka (belum ada dataset), tampilkan judul default netral seperti "Klasifikasi Naïve Bayes" atau placeholder "Klik untuk memberi judul kasus...".
  - Saat pengguna mengunggah file (.xlsx / .csv), otomatis buat judul dari nama file (hapus ekstensi, ubah `_` dan `-` menjadi spasi, format menjadi Title Case).
  - Saat pengguna memilih dataset contoh (seperti Contoh Churn atau Contoh Spam), otomatis perbarui judul sesuai contoh tersebut.
  - Sediakan mode edit langsung (inline editable heading dengan ikon pensil kecil) agar pengguna bebas mengganti nama kasus kapan saja.
  - Simpan judul aktif ini di state/localStorage sesi dan gunakan juga sebagai nama file saat ekspor ke Excel.

### 2. Tab Baru: "Insight & Saran AI" (Stateless / Tanpa Database)
- Tambahkan tab kelima bernama "Insight & Saran AI" di samping tab yang sudah ada (Prediksi, Prior & Likelihood, Evaluasi Model, Dataset).
- Buat Next.js Route Handler di `app/api/insight/route.ts` (atau `pages/api/insight.ts` menyesuaikan struktur router proyek) yang berjalan di sisi server:
  - Ambil `GEMINI_API_KEY` dari `process.env.GEMINI_API_KEY` sebagai provider utama (gunakan model `gemini-2.5-flash` via Google Gemini API).
  - Sediakan fallback opsional ke `GROQ_API_KEY` (model `llama-3.3-70b-versatile` via Groq OpenAI-compatible endpoint) jika `GEMINI_API_KEY` gagal atau terkena rate limit.
  - Jika kedua API key belum diatur di environment variable, kembalikan pesan error yang ramah bahwa API key belum dikonfigurasi.
- Data yang dikirim dari frontend ke `/api/insight` HANYA ringkasan statistik (bukan seluruh dataset mentah):
  - Judul kasus aktif, nama kolom target, daftar kelas target & probabilitas prior-nya.
  - Daftar fitur beserta kategori yang paling berpengaruh (likelihood tertinggi per kelas).
  - Hasil evaluasi model (akurasi, macro F1-score, catatan kelas minoritas jika ada, serta nilai Laplace alpha yang dipakai).
  - Hasil prediksi aktif (jika pengguna sudah menjalankan simulasi di tab Prediksi).
- Minta AI mengembalikan output JSON terstruktur dengan 3 bagian utama dalam bahasa Indonesia yang jelas, objektif, dan mudah dipahami:
  1. `ringkasan`: Penerjemah hasil statistik dan prediksi ke bahasa sehari-hari.
  2. `penyebab`: Analisis kenapa hasilnya seperti itu berdasarkan pola likelihood, prior, dan catatan kualitas/evaluasi data.
  3. `saran_bisnis`: Rekomendasi tindakan atau saran bisnis praktis yang relevan dengan konteks judul kasus dan fitur yang dianalisis.
- Tampilan UI pada tab "Insight & Saran AI":
  - Tombol manual **"Generate Insight & Saran AI"** dengan indikator loading dan penanganan error yang jelas (jangan panggil API otomatis setiap kali slider/parameter digeser agar hemat kuota).
  - Render hasil ke dalam 3 kartu/bagian rapi: **Ringkasan Hasil**, **Kenapa Hasilnya Seperti Ini**, dan **Saran Bisnis / Tindak Lanjut**.
  - Simpan hasil sementara di state sesi; jika dataset, parameter, atau judul kasus berubah, tampilkan penanda bahwa data telah berubah dan pengguna bisa menekan tombol untuk memperbarui insight.
  - Sertakan juga tombol untuk menyalin teks insight atau ikut menyertakannya saat ekspor laporan.

### 3. Update Dokumentasi
- Perbarui `README.md` dan `PRD.md` agar mencantumkan cara konfigurasi environment variable `GEMINI_API_KEY` (dan opsional `GROQ_API_KEY`) serta spesifikasi tab "Insight & Saran AI".
```

---

## Bagian 2: Langkah-Langkah Manual yang Harus Anda Kerjakan

Setelah AI agent selesai memperbarui kode proyek, ikuti langkah-langkah berikut agar fitur AI berjalan dengan aman:

### Langkah 1: Mengambil API Key Gratis dari Google AI Studio (Wajib / Utama)
1. Buka situs **Google AI Studio** di browser: `https://aistudio.google.com/`
2. Masuk (*Sign In*) menggunakan akun Google (Gmail) Anda.
3. Pada menu sebelah kiri atau bagian atas, klik **Get API key**.
4. Klik tombol **Create API key**.
5. Pilih proyek Google Cloud yang tersedia (atau klik **Create API key in new project** jika belum pernah membuat).
6. Salin (*Copy*) kode API Key yang muncul (biasanya diawali dengan `AIzaSy...`) dan simpan di tempat aman. *(Catatan: Jangan bagikan API Key ini ke publik atau mengunggahnya langsung ke repositori GitHub).*

### Langkah 2: (Opsional) Mengambil API Key Cadangan dari Groq
Langkah ini opsional, berguna sebagai cadangan otomatis jika suatu saat limit gratis Gemini tercapai saat presentasi:
1. Buka situs **GroqCloud Console**: `https://console.groq.com/`
2. Daftar atau masuk menggunakan akun Google/GitHub Anda.
3. Masuk ke menu **API Keys** di panel kiri, lalu klik **Create API Key**.
4. Beri nama (misalnya `naive-bayes-app`), klik **Submit**, lalu salin kode key yang muncul (diawali dengan `gsk_...`).

### Langkah 3: Pasang API Key untuk Pengujian di Komputer Lokal
1. Buka folder proyek Next.js Anda di VS Code / editor kode.
2. Di folder paling luar (*root project*, sejajar dengan `package.json`), buat file baru bernama `.env.local`.
3. Isi file `.env.local` dengan format berikut:
   ```env
   GEMINI_API_KEY=tempel_api_key_gemini_anda_di_sini
   GROQ_API_KEY=tempel_api_key_groq_anda_di_sini_jika_ada
   ```
4. Pastikan file `.env.local` sudah tercantum di dalam file `.gitignore` agar tidak ikut ter-upload saat Anda melakukan `git push` ke GitHub.
5. Jalankan ulang server lokal di terminal:
   ```bash
   npm run dev
   ```
6. Buka `http://localhost:3000`, unggah dataset, lalu coba klik tombol **Generate Insight & Saran AI** di tab baru untuk memastikan hasilnya muncul.

### Langkah 4: Pasang API Key di Vercel (Agar Jalan di Link Online)
Karena file `.env.local` tidak ikut terunggah ke GitHub, Anda perlu memasukkan API key secara manual di dashboard Vercel:
1. Buka dashboard **Vercel** (`https://vercel.com/`) dan pilih proyek aplikasi Naïve Bayes Anda (`algorithm-naivebayes`).
2. Masuk ke tab **Settings** (Pengaturan) di bagian atas.
3. Pada menu sebelah kiri, pilih **Environment Variables**.
4. Tambahkan variabel pertama:
   - **Key / Name:** `GEMINI_API_KEY`
   - **Value:** *(tempel API key dari Google AI Studio)*
   - **Environment:** Centang semua (*Production*, *Preview*, *Development*)
   - Klik **Save**.
5. *(Opsional)* Ulangi langkah yang sama untuk menambahkan `GROQ_API_KEY` jika Anda menggunakan API key cadangan.
6. **Penting:** Setelah menyimpan *Environment Variables*, masuk ke tab **Deployments**, klik titik tiga (`...`) pada deployment paling atas, lalu pilih **Redeploy** agar aplikasi online membaca API key yang baru ditambahkan.

---

## Ringkasan Pengecekan Akhir Sebelum Presentasi
- [ ] Judul kasus otomatis berubah saat unggah file `.csv` / `.xlsx` dan bisa diedit manual.
- [ ] Perhitungan Naïve Bayes (Prior, Likelihood, Evaluasi, Prediksi) tetap berjalan lancar tanpa database.
- [ ] Tab **Insight & Saran AI** berhasil menampilkan **Ringkasan Hasil**, **Penyebab**, dan **Saran Bisnis** saat tombol diklik.
- [ ] File `.env.local` tidak ikut ter-push ke repositori publik GitHub.