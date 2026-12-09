# Aplikasi Klasifikasi Naïve Bayes (Categorical)

Studi kasus: Klasifikasi Tingkat Kepuasan Pelanggan Kopi Ajoe Batusangkar. Fleksibel untuk dataset berlabel lain (churn, spam, dll). Semua perhitungan berjalan di browser, tanpa backend dan database.

## Menjalankan
```bash
npm install
npm run dev   # http://localhost:3000
```

## Cara pakai
1. Unggah `.xlsx`/`.csv` (baris 1 header, 1 baris = 1 data, 1 kolom label) atau pakai contoh slide (churn, spam).
2. Sidebar > Pengaturan: pilih kolom target, centang fitur (matikan kolom kode/nama), atur Laplace α dan pembagian data.
3. Kolom angka dengan banyak nilai otomatis dikelompokkan ke 3 rentang (bisa diubah, 0 = tanpa binning).
4. Empat tab: Prediksi, Prior & Likelihood, Evaluasi Model, Dataset. Tombol "Unduh hasil" mengekspor ke Excel.
5. Agar sama dengan Excel manual: isi satu kolom dengan `Latih`/`Uji` lalu pilih "Pakai kolom Latih/Uji".

## Rumus
- Prior = N(Cj) / N latih (tanpa smoothing)
- Likelihood = (n + α) / (N(Cj) + α·k), k = jumlah nilai unik fitur
- Skor = Prior × ∏ Likelihood; Probabilitas = skor ÷ jumlah skor semua kelas
- Split acak: stratified per kelas, jumlah uji = round(n × porsi), seed tetap


